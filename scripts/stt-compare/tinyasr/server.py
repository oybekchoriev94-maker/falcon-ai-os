"""tinyasr uchun OpenAI-mos STT xizmati (POST /v1/audio/transcriptions va /transcribe).

Mavjud `stt-service` bilan bir xil shartnoma: file + language (uz|ru) -> {"text": ...}.
Shuning uchun ai/engines/stt.js ga tegmasdan WHISPER_URL ni shu xizmatga ko'rsatib sinash mumkin.

- uz -> uz.tzf (o'zbek: lotin / lotin+rus / kirill; sukut: lotin)
- ru -> en-ru-uk.tzf (ruscha)
- Chiqish matni standart o'zbek lotiniga keltiriladi (ş->sh, ç->ch, ö->o', ğ->g'); xom matn raw_text'da.
"""
import asyncio
import ctypes
import hmac
import json
import os
import re
import subprocess
import time
from array import array

import uvicorn
from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile

from orthography import normalize_orthography

LIB_PATH = os.getenv("TINYASR_LIB", "/app/libtinyasr.so")
MODELS_DIR = os.getenv("MODELS_DIR", "/models")
PORT = int(os.getenv("PORT", "8082"))
BEAM = int(os.getenv("TINYASR_BEAM", "4"))
THREADS = int(os.getenv("TINYASR_THREADS", "2"))
CONCURRENCY = int(os.getenv("STT_CONCURRENCY", "2"))
MAX_AUDIO_MB = int(os.getenv("MAX_AUDIO_MB", "25"))
AUTH_TOKEN = os.getenv("STT_AUTH_TOKEN", "").strip()
# O'zbek varianti: bo'sh = avtomatik (kodida "uz" + "lat" bor birinchisi). Ro'yxat /health da ko'rinadi.
UZ_LANG = os.getenv("TINYASR_UZ_LANG", "").strip()
ALLOWED = {"uz", "ru"}

lib = ctypes.CDLL(LIB_PATH)
lib.tinyasr_load.restype = ctypes.c_void_p
lib.tinyasr_load.argtypes = [ctypes.c_char_p, ctypes.c_size_t, ctypes.c_char_p, ctypes.c_size_t,
                             ctypes.c_char_p, ctypes.c_size_t]
lib.tinyasr_lang_count.restype = ctypes.c_uint32
lib.tinyasr_lang_count.argtypes = [ctypes.c_void_p]
lib.tinyasr_lang.restype = ctypes.c_char_p
lib.tinyasr_lang.argtypes = [ctypes.c_void_p, ctypes.c_uint32]
lib.tinyasr_set_threads.argtypes = [ctypes.c_void_p, ctypes.c_uint32]
lib.tinyasr_file_new.restype = ctypes.c_void_p
lib.tinyasr_file_new.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_float), ctypes.c_size_t,
                                 ctypes.c_char_p, ctypes.c_uint32]
lib.tinyasr_file_next.restype = ctypes.c_char_p
lib.tinyasr_file_next.argtypes = [ctypes.c_void_p]
lib.tinyasr_file_lang.restype = ctypes.c_char_p
lib.tinyasr_file_lang.argtypes = [ctypes.c_void_p]
lib.tinyasr_file_free.argtypes = [ctypes.c_void_p]
lib.tinyasr_version.restype = ctypes.c_uint32


def _load(model_file: str) -> ctypes.c_void_p:
    asr = open(os.path.join(MODELS_DIR, model_file), "rb").read()
    vad = open(os.path.join(MODELS_DIR, "silero_vad.onnx"), "rb").read()
    err = ctypes.create_string_buffer(512)
    m = lib.tinyasr_load(asr, len(asr), vad, len(vad), err, len(err))
    if not m:
        raise RuntimeError(f"{model_file} yuklanmadi: {err.value.decode(errors='replace')}")
    lib.tinyasr_set_threads(m, THREADS)
    return m


def _langs(m) -> list[str]:
    return [lib.tinyasr_lang(m, i).decode() for i in range(lib.tinyasr_lang_count(m))]


print(f"tinyasr kutubxona versiyasi: {lib.tinyasr_version()}", flush=True)
MODELS = {"uz": _load("uz.tzf"), "ru": _load("en-ru-uk.tzf")}
LANGS = {k: _langs(v) for k, v in MODELS.items()}
print(f"tillar: {LANGS}", flush=True)


def _pick_uz() -> str:
    if UZ_LANG:
        if UZ_LANG not in LANGS["uz"]:
            raise SystemExit(f"TINYASR_UZ_LANG={UZ_LANG} modelda yo'q: {LANGS['uz']}")
        return UZ_LANG
    for code in LANGS["uz"]:
        if re.search(r"lat", code, re.I) and not re.search(r"rus|ru$", code, re.I):
            return code
    return LANGS["uz"][0]


LANG_CODE = {"uz": _pick_uz(), "ru": "ru"}
print(f"tanlangan til kodlari: {LANG_CODE}", flush=True)

app = FastAPI()
_sem: asyncio.Semaphore | None = None


def _check_auth(authorization: str | None):
    if not AUTH_TOKEN:
        return
    supplied = authorization[7:].strip() if authorization and authorization.lower().startswith("bearer ") else ""
    if not hmac.compare_digest(supplied, AUTH_TOKEN):
        raise HTTPException(401, "Ruxsat yo'q")


def _decode(audio: bytes) -> array:
    """Istalgan audio/video -> 16 kHz mono float32 (ffmpeg)."""
    # pipe:0 emas, vaqtinchalik FAYL: telefon/Telegram .m4a (mp4) yozuvlarida "moov" bloki
    # oxirida bo'ladi — ffmpeg uni quvurdan o'qiy olmaydi ("partial file").
    import tempfile
    fd, path = tempfile.mkstemp(suffix=".audio")
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(audio)
        p = subprocess.run(
            ["ffmpeg", "-nostdin", "-v", "error", "-i", path, "-f", "f32le", "-ac", "1", "-ar", "16000", "pipe:1"],
            capture_output=True, timeout=300,
        )
    finally:
        try:
            os.unlink(path)
        except OSError:
            pass
    if p.returncode != 0 or not p.stdout:
        raise ValueError("Audio o'qilmadi: " + p.stderr.decode(errors="replace")[:200])
    a = array("f")
    a.frombytes(p.stdout)
    return a


def _transcribe(audio: bytes, lang: str) -> dict:
    pcm = _decode(audio)
    n = len(pcm)
    buf = (ctypes.c_float * n).from_buffer(pcm)
    f = lib.tinyasr_file_new(MODELS[lang], buf, n, LANG_CODE[lang].encode(), BEAM)
    if not f:
        raise RuntimeError("tinyasr_file_new NULL qaytardi")
    words = []
    try:
        while True:
            piece = lib.tinyasr_file_next(f)
            if piece is None:
                break
            words.extend(json.loads(piece.decode("utf-8")))
    finally:
        lib.tinyasr_file_free(f)
    raw = " ".join(w["text"].strip() for w in words if w.get("text", "").strip()).strip()
    return {"text": normalize_orthography(raw), "raw_text": raw, "language": lang,
            "duration": n / 16000.0, "words": words}


@app.on_event("startup")
async def _startup():
    global _sem
    _sem = asyncio.Semaphore(CONCURRENCY)


@app.get("/health")
async def health():
    return {"ok": True, "version": int(lib.tinyasr_version()), "langs": LANGS, "selected": LANG_CODE,
            "commit": open(os.path.join(MODELS_DIR, "COMMIT")).read().strip()}


async def _handle(file: UploadFile, language: str, authorization: str | None, verbose: bool):
    _check_auth(authorization)
    lang = (language or "uz").strip().lower()[:2]
    if lang not in ALLOWED:
        raise HTTPException(400, f'"{language}" tili qo\'llab-quvvatlanmaydi (faqat uz, ru)')
    audio = await file.read()
    if len(audio) > MAX_AUDIO_MB * 1024 * 1024:
        raise HTTPException(413, "Audio juda katta")
    assert _sem is not None
    async with _sem:
        t0 = time.perf_counter()
        try:
            res = await asyncio.get_running_loop().run_in_executor(None, _transcribe, audio, lang)
        except ValueError as e:
            raise HTTPException(400, str(e))
        res["seconds"] = time.perf_counter() - t0
    if not verbose:
        res.pop("words", None)
    return res


@app.post("/v1/audio/transcriptions")
async def transcriptions(file: UploadFile = File(...), language: str = Form("uz"),
                         verbose: str = Form(""), authorization: str | None = Header(None),
                         # OpenAI-mos maydonlar (e'tiborsiz): model, prompt, temperature, response_format
                         model: str = Form(""), prompt: str = Form(""), temperature: str = Form(""),
                         response_format: str = Form("json")):
    return await _handle(file, language, authorization, bool(verbose))


@app.post("/transcribe")
async def transcribe_legacy(file: UploadFile = File(...), language: str = Form("uz"),
                            verbose: str = Form(""), authorization: str | None = Header(None)):
    return await _handle(file, language, authorization, bool(verbose))


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=PORT)
