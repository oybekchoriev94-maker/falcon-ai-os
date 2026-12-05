#!/usr/bin/env python3
"""
Falcon AI OS — Uzbek Neural TTS Service
Powered by Microsoft Edge-TTS (uz-UZ-MadinaNeural: Uzbek Female Voice)
Listens on 0.0.0.0:8082
Features:
- Natural voice tuning: rate="-8%", pitch="-2Hz"
- Comprehensive Uzbek text normalization (Markdown, emojis, apostrophes oʻ/gʻ, UZI/mg/ml/°C)
- In-memory async streaming & multi-tier RAM/disk caching
"""

import asyncio
import hashlib
import io
import json
import logging
import os
import re
import subprocess
import urllib.parse
from http.server import HTTPServer, BaseHTTPRequestHandler
from socketserver import ThreadingMixIn

import edge_tts

logging.basicConfig(level=logging.INFO, format='%(asctime)s [%(levelname)s] %(message)s')

DEFAULT_VOICE = "uz-UZ-MadinaNeural"  # O'zbekcha ayol ovozi (Madina)
DEFAULT_RATE = "-8%"                 # Tabiiy va tushunarli ohang tezligi
DEFAULT_PITCH = "-2Hz"               # Yoqimli va sokin tembr

CACHE_DIR = "/tmp/falcon_tts_cache"
os.makedirs(CACHE_DIR, exist_ok=True)

# Xotiradagi tezkor kesh (RAM)
_MEMORY_CACHE = {}

def get_cache_key(text: str, voice: str) -> str:
    return hashlib.md5(f"{text}|{voice}".encode("utf-8")).hexdigest()

def sanitize_voice(voice_val):
    if not voice_val or str(voice_val).strip() in ('None', 'null', 'undefined', ''):
        return DEFAULT_VOICE
    v = str(voice_val).strip()
    if v in ('registratura', 'oqtosh', 'madina', 'female', 'uzbek'):
        return DEFAULT_VOICE
    if v in ('sardor', 'male'):
        return 'uz-UZ-SardorNeural'
    return v

def normalize_uzbek_text_for_tts(text: str) -> str:
    """
    O'zbek tili uchun TTS normalizer:
    1. Markdown va ortiqcha formatlash belgilarini tozalash
    2. Emojilar va piktogrammalarni olib tashlash
    3. Tibbiy va metrik qisqartmalarni o'qilishi bo'yicha kengaytirish (UZI, mg, ml, °C va boshqalar)
    4. O'zbekcha o' / g' apostroflarini standart oʻ / gʻ (U+02BB) shakliga keltirish
    """
    if not text:
        return ""

    # 1. Markdown tozalash
    # Havolalar: [Matn](URL) -> Matn
    text = re.sub(r'\[([^\]]+)\]\([^)]+\)', r'\1', text)
    # Rasmlar: ![Alt](URL) -> ''
    text = re.sub(r'!\[[^\]]*\]\([^)]+\)', '', text)
    # Kod bloklari va inline kod: `kod` -> kod
    text = re.sub(r'```[\s\S]*?```', '', text)
    text = re.sub(r'`([^`]+)`', r'\1', text)
    # Qalin va qiya: **matn**, *matn*, __matn__, _matn_
    text = re.sub(r'\*\*([^*]+)\*\*', r'\1', text)
    text = re.sub(r'\*([^*]+)\*', r'\1', text)
    text = re.sub(r'__([^_]+)__', r'\1', text)
    text = re.sub(r'_([^_]+)_', r'\1', text)
    # Sarlavha (#), iqtibos (>), o'chirilgan (~~)
    text = re.sub(r'^#{1,6}\s*', '', text, flags=re.MULTILINE)
    text = re.sub(r'^>\s*', '', text, flags=re.MULTILINE)
    text = re.sub(r'~~([^~]+)~~', r'\1', text)
    # Ro'yxat belgilari (*, -, +, 1.) qator boshida
    text = re.sub(r'^\s*[-*+]\s+', '', text, flags=re.MULTILINE)
    text = re.sub(r'^\s*\d+\.\s+', '', text, flags=re.MULTILINE)
    # Ajratuvchi chiziqlar (---, ***)
    text = re.sub(r'^[-\*_]{3,}\s*$', '', text, flags=re.MULTILINE)

    # 2. Emojilar va maxsus piktogrammalarni olib tashlash
    text = re.sub(r'[\U00010000-\U0010ffff]', '', text)
    text = re.sub(r'[\u2600-\u27BF]', '', text)
    text = re.sub(r'[\u200B-\u200D\uFEFF]', '', text)

    # 3. Tibbiy va metrik qisqartmalarni to'liq so'zlarga aylantirish
    # Tibbiy tekshiruvlar
    text = re.sub(r'\bUZI\b', 'U-Z-I', text)
    text = re.sub(r'\bUzi\b', 'U-Z-I', text)
    text = re.sub(r'\buzi\b', 'U-Z-I', text)
    text = re.sub(r'\bEKG\b', 'E-K-G', text)
    text = re.sub(r'\bEkg\b', 'E-K-G', text)
    text = re.sub(r'\bMRT\b', 'M-R-T', text)
    text = re.sub(r'\bKT\b', 'K-T', text)

    # Harorat (°C)
    text = re.sub(r'(\d+(?:[.,]\d+)?)\s*°\s*[Cc]\b', r'\1 gradus', text)
    text = re.sub(r'°\s*[Cc]\b', 'gradus', text)
    text = re.sub(r'°', ' daraja ', text)

    # Dozalar va hajmlar (mg, ml, kg, gr, sm, mm)
    text = re.sub(r'(\d+)\s*mg\b', r'\1 milligramm', text, flags=re.IGNORECASE)
    text = re.sub(r'(\d+)\s*ml\b', r'\1 millilitr', text, flags=re.IGNORECASE)
    text = re.sub(r'(\d+)\s*kg\b', r'\1 kilogramm', text, flags=re.IGNORECASE)
    text = re.sub(r'(\d+)\s*gr\b', r'\1 gramm', text, flags=re.IGNORECASE)
    text = re.sub(r'(\d+)\s*sm\b', r'\1 santimetr', text, flags=re.IGNORECASE)
    text = re.sub(r'(\d+)\s*mm\b', r'\1 millimetr', text, flags=re.IGNORECASE)
    text = re.sub(r'mm\s*sim\.?\s*ust\.?', 'millimetr simob ustuni', text, flags=re.IGNORECASE)

    # 4. O'zbekcha o' va g' apostroflarini standartlashtirish (U+02BB modifier letter turned comma)
    text = re.sub(r"[oO]['`’‘ʻʼ]", lambda m: 'Oʻ' if m.group(0)[0] == 'O' else 'oʻ', text)
    text = re.sub(r"[gG]['`’‘ʻʼ]", lambda m: 'Gʻ' if m.group(0)[0] == 'G' else 'gʻ', text)

    # 5. Ortiqcha probellar va qatorlarni tozalash
    text = re.sub(r'[ \t]+', ' ', text)
    text = re.sub(r'\n{2,}', '\n', text)
    return text.strip()

async def _synthesize_edge_tts(text: str, voice: str, rate: str = DEFAULT_RATE, pitch: str = DEFAULT_PITCH) -> bytes:
    """Edge-TTS orqali to'g'ridan-to'g'ri xotiraga MP3 oqimini yig'ish"""
    comm = edge_tts.Communicate(text, voice, rate=rate, pitch=pitch)
    mp3_chunks = []
    async for chunk in comm.stream():
        if chunk["type"] == "audio":
            mp3_chunks.append(chunk["data"])
    return b"".join(mp3_chunks)

def generate_speech_sync(raw_text: str, voice: str = DEFAULT_VOICE, out_format: str = "wav", rate: str = DEFAULT_RATE, pitch: str = DEFAULT_PITCH) -> bytes:
    voice = sanitize_voice(voice)
    clean_text = normalize_uzbek_text_for_tts(raw_text)
    if not clean_text:
        return b""

    # Xotira va disk keshi kaliti
    key = f"{get_cache_key(f'{clean_text}|{rate}|{pitch}', voice)}_{out_format}"
    if key in _MEMORY_CACHE:
        return _MEMORY_CACHE[key]

    disk_path = os.path.join(CACHE_DIR, f"{key}.{out_format}")
    if os.path.exists(disk_path):
        try:
            with open(disk_path, "rb") as f:
                data = f.read()
                if len(data) > 44:
                    _MEMORY_CACHE[key] = data
                    return data
        except Exception:
            pass

    try:
        mp3_bytes = asyncio.run(_synthesize_edge_tts(clean_text, voice, rate=rate, pitch=pitch))
        if not mp3_bytes or len(mp3_bytes) < 100:
            logging.error(f"edge_tts audio qaytarmadi: matn='{clean_text[:50]}'")
            return b""

        if out_format == "mp3":
            final_bytes = mp3_bytes
        else:
            # WAV ga o'tkazish (ffmpeg pipe orqali xotirada)
            wav_cmd = [
                "ffmpeg", "-y", "-i", "pipe:0",
                "-f", "wav",
                "-acodec", "pcm_s16le",
                "-ar", "24000",
                "-ac", "1",
                "pipe:1"
            ]
            wav_res = subprocess.run(
                wav_cmd,
                input=mp3_bytes,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                timeout=10
            )
            if wav_res.returncode == 0 and len(wav_res.stdout) > 44:
                final_bytes = wav_res.stdout
            else:
                logging.warning("ffmpeg pipe konversiya xatosi, mp3 qaytarilmoqda")
                final_bytes = mp3_bytes

        if len(final_bytes) > 44:
            _MEMORY_CACHE[key] = final_bytes
            try:
                with open(disk_path, "wb") as f:
                    f.write(final_bytes)
            except Exception as e:
                logging.warning(f"Kesh yozishda xatolik: {e}")

        return final_bytes
    except Exception as err:
        logging.error(f"TTS sintez xatosi: {err}")
        return b""

class ThreadedHTTPServer(ThreadingMixIn, HTTPServer):
    daemon_threads = True

class TTSHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        path = getattr(self, 'path', '')
        if "health" not in path:
            logging.info("%s - - [%s] %s" % (self.client_address[0], self.log_date_time_string(), format % args))

    def send_cors(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization')

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_cors()
        self.end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        params = urllib.parse.parse_qs(parsed.query)

        if parsed.path in ('/health', '/api/health'):
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_cors()
            self.end_headers()
            resp = {
                "status": "ok",
                "service": "falcon-uzbek-tts",
                "default_voice": DEFAULT_VOICE,
                "rate": DEFAULT_RATE,
                "pitch": DEFAULT_PITCH,
                "gender": "female",
                "language": "uz-UZ"
            }
            self.wfile.write(json.dumps(resp).encode('utf-8'))
            return

        if parsed.path in ('/api/voices', '/voices'):
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_cors()
            self.end_headers()
            resp = {
                "voices": [
                    {"name": "uz-UZ-MadinaNeural", "locale": "uz-UZ", "gender": "Female", "description": "O'zbek (Madina) — Ayol"},
                    {"name": "uz-UZ-SardorNeural", "locale": "uz-UZ", "gender": "Male", "description": "O'zbek (Sardor) — Erkak"}
                ]
            }
            self.wfile.write(json.dumps(resp).encode('utf-8'))
            return

        if parsed.path in ('/speak', '/api/speak', '/synthesize', '/api/synthesize', '/tts'):
            text = params.get('text', [''])[0].strip()
            voice = sanitize_voice(params.get('voice', [DEFAULT_VOICE])[0])
            fmt = params.get('format', ['mp3'])[0].lower()
            rate = params.get('rate', [DEFAULT_RATE])[0]
            pitch = params.get('pitch', [DEFAULT_PITCH])[0]

            if not text:
                self.send_response(400)
                self.send_header('Content-Type', 'application/json')
                self.send_cors()
                self.end_headers()
                self.wfile.write(b'{"error": "text query parametri kerak"}')
                return

            audio_data = generate_speech_sync(text, voice, out_format=fmt, rate=rate, pitch=pitch)
            if not audio_data:
                self.send_response(502)
                self.send_header('Content-Type', 'application/json')
                self.send_cors()
                self.end_headers()
                self.wfile.write(b'{"error": "TTS ovoz generatsiya qilib bo\'lmadi"}')
                return

            self.send_response(200)
            content_type = "audio/wav" if fmt == "wav" else "audio/mpeg"
            self.send_header('Content-Type', content_type)
            self.send_header('Content-Length', str(len(audio_data)))
            self.send_header('Cache-Control', 'public, max-age=86400')
            self.send_cors()
            self.end_headers()
            self.wfile.write(audio_data)
            return

        self.send_response(404)
        self.send_header('Content-Type', 'application/json')
        self.send_cors()
        self.end_headers()
        self.wfile.write(b'{"error": "Not Found"}')

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)

        if parsed.path in ('/synthesize', '/api/synthesize'):
            length = int(self.headers.get('Content-Length', 0))
            body_bytes = self.rfile.read(length)
            try:
                body = json.loads(body_bytes.decode('utf-8'))
            except Exception:
                body = {}

            text = str(body.get('text', '')).strip()
            voice = sanitize_voice(body.get('voice'))
            fmt = str(body.get('format', 'wav')).lower()
            rate = str(body.get('rate', DEFAULT_RATE))
            pitch = str(body.get('pitch', DEFAULT_PITCH))

            if not text:
                self.send_response(400)
                self.send_header('Content-Type', 'application/json')
                self.send_cors()
                self.end_headers()
                self.wfile.write(b'{"error": "text maydoni kerak"}')
                return

            audio_data = generate_speech_sync(text, voice, out_format=fmt, rate=rate, pitch=pitch)
            if not audio_data:
                self.send_response(502)
                self.send_header('Content-Type', 'application/json')
                self.send_cors()
                self.end_headers()
                self.wfile.write(b'{"error": "TTS ovoz hosil qilinmadi"}')
                return

            self.send_response(200)
            content_type = "audio/wav" if fmt == "wav" else "audio/mpeg"
            self.send_header('Content-Type', content_type)
            self.send_header('Content-Length', str(len(audio_data)))
            self.send_header('Cache-Control', 'no-store')
            self.send_cors()
            self.end_headers()
            self.wfile.write(audio_data)
            return

        self.send_response(404)
        self.send_header('Content-Type', 'application/json')
        self.send_cors()
        self.end_headers()
        self.wfile.write(b'{"error": "Not Found"}')

def run(port=8082):
    server_address = ('0.0.0.0', port)
    httpd = ThreadedHTTPServer(server_address, TTSHandler)
    logging.info(f"🚀 Falcon AI OS Uzbek Neural TTS Service running on 0.0.0.0:{port} (Voice: {DEFAULT_VOICE}, Rate: {DEFAULT_RATE}, Pitch: {DEFAULT_PITCH})")
    httpd.serve_forever()

if __name__ == '__main__':
    run(8082)
