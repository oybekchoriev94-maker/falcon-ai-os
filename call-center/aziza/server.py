"""Aziza telefonda: Asterisk AudioSocket <-> eshitish (tinyasr), suhbat (ilova), gapirish (Gapiring).

Bu xizmat FAQAT quloq va og'iz: nima deyishni ilova (/api/calls/aziza/turn) hal qiladi.
Ovoz hech qayerga yozilmaydi. Har qanday xatoda aloqa yopiladi va stansiya bemorni
xodimga ulaydi, shuning uchun bu yerda qayta urinishlar yo'q.

AudioSocket paketi: turi (1 bayt) + uzunligi (2 bayt, BE) + ma'lumot.
  0x00 tugadi · 0x01 suhbat UUID · 0x03 tugma · 0x10 ovoz (8 kHz, 16 bit, 20 ms = 320 bayt)
"""
import collections
import io
import json
import os
import queue
import re
import socket
import socketserver
import struct
import threading
import time
import urllib.request
import uuid
import wave

import numpy as np
import onnxruntime as ort
from gapiring import Gapiring

APP_URL = os.environ.get("APP_URL", "http://app:3000/api/calls/aziza/turn")
STT_URL = os.environ.get("STT_URL", "http://tinyasr:8082/v1/audio/transcriptions")
TOKEN = os.environ.get("CC_EVENTS_TOKEN", "")
STT_TOKEN = os.environ.get("STT_AUTH_TOKEN", "")
VOICE = os.environ.get("AZIZA_VOICE", "f1")
MAX_CALLS = int(os.environ.get("AZIZA_MAX_CALLS", "4"))

RATE, FRAME = 8000, 320
SILENCE = bytes(FRAME)
START_TIMEOUT = 7.0    # shuncha jim tursa: "Sizni eshitmadim"
MAX_SPEECH = 15.0
PREROLL = 20           # 32 ms li bo'laklar: gap boshi kesilmasin
BARGE = 10             # Aziza gapirayotganda ~0,3 s uzluksiz nutq — bemor gapni bo'ldi
# Ko'p aytiladigan gaplar ishga tushishda tayyorlanadi, qo'ng'iroqda kutilmaydi
WARM = [
    "Men raqamli yordamchi Azizaman, suhbatimiz matni saqlanadi.",
    "Qaysi kunga yozay, bugunmi yoki ertagami?", "Familiya va ismingizni ayting.",
    "Sizni eshitmadim.", "Kechirasiz, tushunmadim.", "Kechirasiz, to'liq eshitilmadi.",
    "Hozir sizni xodimimizga ulayman.", "Yana savolingiz bormi?", "Qaysi biri qulay?",
    "To'g'rimi?", "Rahmat.", "Siz qabulga yozildingiz.", "Arzimaydi.", "Sog' bo'ling!",
]


def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)


# ---------- Gapirish ----------
def _lowpass(taps=63, cut=3400 / 24000):
    n = np.arange(taps) - (taps - 1) / 2
    h = 2 * cut * np.sinc(2 * cut * n) * np.hamming(taps)
    return (h / h.sum()).astype(np.float32)


FIR = _lowpass()


class Downsampler:
    """24 kHz float -> 8 kHz int16, bo'lakma-bo'lak (choksiz)."""

    def __init__(self):
        self.tail, self.skip = np.zeros(len(FIR) - 1, np.float32), 0

    def __call__(self, x):
        x = np.asarray(x, np.float32).ravel()
        buf = np.concatenate([self.tail, x])
        self.tail = buf[-(len(FIR) - 1):]
        y = np.convolve(buf, FIR, "valid")
        out = y[self.skip::3]
        self.skip = (self.skip - len(y)) % 3
        return (np.clip(out, -1, 1) * 32000).astype("<i2").tobytes()


class Speaker:
    def __init__(self):
        self.tts = Gapiring(os.environ.get("AZIZA_MODEL", "large"), threads=int(os.environ.get("AZIZA_TTS_THREADS", "4")))
        self.lock = threading.Lock()
        self.cache = collections.OrderedDict()  # faqat xotirada: gapda bemor ismi bo'lishi mumkin

    def stream(self, text):
        hit = self.cache.get(text)
        if hit:
            yield hit
            return
        down, parts, size = Downsampler(), [], 0
        # Model ba'zan gap oxiriga yo'q so'zlarni qo'shib yuboradi — uzunligi cheklanadi
        limit = int((len(text) / 9 + 1.5) * RATE * 2)
        with self.lock:
            for chunk in self.tts.stream(text, voice=VOICE, role="assistant", manner="warm"):
                pcm = down(chunk)
                parts.append(pcm)
                yield pcm
                size += len(pcm)
                if size > limit:
                    log("gap uzayib ketdi, kesildi")
                    return
        self.cache[text] = b"".join(parts)
        while len(self.cache) > 200:
            self.cache.popitem(last=False)


def sentences(text):
    return [s for s in re.split(r"(?<=[.!?])\s+", text.strip()) if s]


# ---------- Eshitish ----------
class Vad:
    """Silero VAD, 8 kHz: 256 namuna (32 ms) -> nutq ehtimoli."""
    SIZE = 512  # bayt

    def __init__(self, path=os.environ.get("VAD_MODEL", "/models/silero_vad.onnx")):
        o = ort.SessionOptions()
        o.intra_op_num_threads = o.inter_op_num_threads = 1
        self.net = ort.InferenceSession(path, o, providers=["CPUExecutionProvider"])

    def start(self):
        self.state, self.ctx = np.zeros((2, 1, 128), np.float32), np.zeros(32, np.float32)

    def __call__(self, pcm):
        x = np.frombuffer(pcm, "<i2").astype(np.float32) / 32768
        full = np.concatenate([self.ctx, x])[None]
        p, self.state = self.net.run(None, {"input": full, "state": self.state, "sr": np.array(RATE, np.int64)})
        self.ctx = x[-32:]
        return float(p[0][0])


def post(url, body, ctype, headers, timeout):
    req = urllib.request.Request(url, body, {"Content-Type": ctype, **headers})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)


def transcribe(pcm):
    f = io.BytesIO()
    with wave.open(f, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes(pcm)
    b = uuid.uuid4().hex
    body = (f'--{b}\r\nContent-Disposition: form-data; name="language"\r\n\r\nuz\r\n'
            f'--{b}\r\nContent-Disposition: form-data; name="file"; filename="a.wav"\r\n'
            f"Content-Type: audio/wav\r\n\r\n").encode() + f.getvalue() + f"\r\n--{b}--\r\n".encode()
    head = {"Authorization": f"Bearer {STT_TOKEN}"} if STT_TOKEN else {}
    return (post(STT_URL, body, f"multipart/form-data; boundary={b}", head, 10).get("text") or "").strip()


def turn(ai_id, event, text=""):
    body = json.dumps({"ai_id": ai_id, "event": event, "text": text[:1000]}).encode()
    return post(APP_URL, body, "application/json", {"X-Device-Token": TOKEN}, 8)


class Gone(Exception):
    """Bemor go'shakni qo'ydi."""


def is_echo(heard, said):
    """Karnaydan qaytgan Azizaning o'z ovozi: so'zlarning ko'pi u hozir aytgan gapdan."""
    norm = lambda t: re.findall(r"\w+", re.sub(r"['’‘ʻʼ`]", "", t.lower()))
    h, known = norm(heard), set(norm(said))
    return len(h) >= 2 and sum(w in known for w in h) / len(h) >= 0.7


# ---------- Bitta qo'ng'iroq ----------
class Call:
    def __init__(self, sock):
        self.sock, self.inq, self.out = sock, queue.Queue(), collections.deque()
        self.gone, self.key, self.ai_id, self.rest = threading.Event(), None, None, b""
        self.ready, self.stop = threading.Event(), threading.Event()
        self.mouth, self.barge, self.cut = None, True, False

    def read_exact(self, n):
        buf = b""
        while len(buf) < n:
            part = self.sock.recv(n - len(buf))
            if not part:
                raise ConnectionError
            buf += part
        return buf

    def reader(self):
        try:
            while True:
                kind, size = struct.unpack(">BH", self.read_exact(3))
                data = self.read_exact(size) if size else b""
                if kind == 0x00:
                    break
                if kind == 0x01:
                    self.ai_id = str(uuid.UUID(bytes=data))
                    self.ready.set()
                elif kind == 0x03:
                    self.key = data.decode("ascii", "ignore")
                elif kind == 0x10:
                    self.inq.put(data)
        except (OSError, ValueError):
            pass
        self.gone.set()
        self.ready.set()
        self.inq.put(None)

    def writer(self):
        """Har 20 ms da bitta bo'lak: gap bo'lmasa — jimlik (liniya ochiq tursin)."""
        due = time.monotonic()
        try:
            while not self.gone.is_set():
                pcm = self.out.popleft() if self.out else SILENCE
                self.sock.sendall(b"\x10" + struct.pack(">H", len(pcm)) + pcm)
                due += 0.02
                wait = due - time.monotonic()
                if wait > 0:
                    time.sleep(wait)
                elif wait < -0.5:
                    due = time.monotonic()
        except OSError:
            self.gone.set()
            self.inq.put(None)

    def push(self, pcm, last=False):
        data = self.rest + pcm
        if last:
            data += bytes(-len(data) % FRAME)
        cut = len(data) - len(data) % FRAME
        self.out.extend(data[i:i + FRAME] for i in range(0, cut, FRAME))
        self.rest = data[cut:]

    def synth(self, text, speaker):
        try:
            for s in sentences(text):
                voice = speaker.stream(s)
                for pcm in voice:
                    if self.gone.is_set() or self.stop.is_set():
                        voice.close()
                        return
                    self.push(pcm)
                self.push(bytes(FRAME * 9), last=True)  # gaplar orasida 0,18 s
        except Exception as e:  # noqa: BLE001
            log("ovoz XATO:", type(e).__name__, e)
            self.failed = True

    failed = False

    def say(self, text, speaker):
        """Gapirishni boshlaydi; tugashini kutmaydi — bemor gapni bo'lishi mumkin."""
        self.stop.clear()
        self.rest = b""
        self.mouth = threading.Thread(target=self.synth, args=(text, speaker), daemon=True)
        self.mouth.start()

    def talking(self):
        if self.failed:
            raise RuntimeError("ovoz yasalmadi")
        return self.mouth.is_alive() or bool(self.out)

    def finish(self):
        while self.talking():
            if self.gone.is_set():
                raise Gone
            time.sleep(0.02)

    def hush(self):
        self.stop.set()
        self.mouth.join()
        self.out.clear()
        self.cut = True

    def listen(self, vad, pause):
        """Bemor gapini kutadi. Qaytaradi: ovoz (bytes) yoki None — jim turdi / tugma bosdi."""
        vad.start()
        buf, pre, speech = b"", collections.deque(maxlen=PREROLL), None
        hot = quiet = 0
        waited, self.cut = 0.0, False
        while True:
            try:
                data = self.inq.get(timeout=0.1)
            except queue.Empty:
                data = bytes(1600)  # ba'zi telefonlar jimlikda paket yubormaydi: bu ham jimlik
            if data is None:
                raise Gone
            if self.key:
                self.hush()
                return None
            buf += data
            while len(buf) >= vad.SIZE:
                win, buf = buf[:vad.SIZE], buf[vad.SIZE:]
                p = vad(win)
                if speech is None:
                    pre.append(win)
                    hot = hot + 1 if p > 0.5 else 0
                    talking = self.talking()
                    if talking and self.barge and hot >= BARGE:
                        self.hush()
                        talking = False
                    if not talking:
                        waited += 0.032
                    if hot >= 3 and not talking:
                        speech, quiet = list(pre), 0
                    elif waited > START_TIMEOUT:
                        return None
                else:
                    speech.append(win)
                    quiet = quiet + 1 if p < 0.35 else 0
                    if quiet * 0.032 >= pause or len(speech) * 0.032 >= MAX_SPEECH:
                        return b"".join(speech)

    def run(self, speaker, vad):
        threading.Thread(target=self.reader, daemon=True).start()
        if not self.ready.wait(3) or not self.ai_id:
            return
        threading.Thread(target=self.writer, daemon=True).start()
        tag = self.ai_id[:8]
        log(tag, "boshlandi")
        reply = turn(self.ai_id, "start")
        say = reply["say"]
        while True:
            self.say(say, speaker)
            if reply["next"] != "listen":
                self.finish()
                log(tag, "tugadi:", reply["next"])
                return
            pcm = self.listen(vad, reply.get("pause", 0.7))
            t0 = time.monotonic()
            if self.key:
                self.key = None
                reply = turn(self.ai_id, "say", "operator")
                say = reply["say"]
                continue
            text = transcribe(pcm) if pcm else ""
            t1 = time.monotonic()
            if self.cut and (not text or is_echo(text, say)):
                # Yo'tal yoki karnaydan qaytgan o'z ovozi: gap qaytadan aytiladi
                self.barge = not text
                log(tag, "aks-sado" if text else "shovqin")
                say = reply["say"]
                continue
            reply = turn(self.ai_id, "say" if text else "silence", text)
            say = reply["say"]
            # Matnning o'zi logga yozilmaydi: unda ism va shikoyat bor
            log(tag, f"gap {len(pcm or b'') / 16000:.1f}s{' (bo`lib)' if self.cut else ''} eshitish {t1 - t0:.2f}s javob {time.monotonic() - t1:.2f}s")


class Handler(socketserver.BaseRequestHandler):
    def handle(self):
        srv = self.server
        if not srv.seats.acquire(blocking=False):
            log("joy yo'q, xodimga")
            return
        call = Call(self.request)
        try:
            self.request.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
            call.run(srv.speaker, Vad())
        except Gone:
            log((call.ai_id or "?")[:8], "bemor qo'ydi")
        except Exception as e:  # noqa: BLE001 — istalgan xatoda xodimga o'tadi
            log((call.ai_id or "?")[:8], "XATO:", type(e).__name__, e)
        finally:
            call.gone.set()
            srv.seats.release()
            try:
                self.request.sendall(b"\x00\x00\x00")
            except OSError:
                pass


class Server(socketserver.ThreadingTCPServer):
    daemon_threads = allow_reuse_address = True


def main():
    if not TOKEN:
        raise SystemExit("CC_EVENTS_TOKEN kerak")
    speaker = Speaker()
    Vad()
    def warm():
        t = time.monotonic()
        for text in WARM:
            for _ in speaker.stream(text):
                pass
        log(f"{len(WARM)} ta gap {time.monotonic() - t:.1f}s da tayyor")

    # Orqa fonda: qo'ng'iroqlar shu vaqtda ham qabul qilinadi
    threading.Thread(target=warm, daemon=True).start()
    with Server(("0.0.0.0", int(os.environ.get("PORT", "9092"))), Handler) as srv:
        srv.speaker, srv.seats = speaker, threading.BoundedSemaphore(MAX_CALLS)
        log("Aziza qo'ng'iroq kutyapti")
        srv.serve_forever()


if __name__ == "__main__":
    main()
