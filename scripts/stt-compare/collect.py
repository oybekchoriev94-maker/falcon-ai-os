#!/usr/bin/env python3
"""Bir nechta STT xizmatiga bir xil audiolarni yuborib, javoblarni JSON'ga yig'adi.
Faqat standart kutubxona (pip kerak emas). Hisoblash — score.mjs da (ilovaning o'z ITN'i bilan).

    python3 collect.py --audio ./audio-uz --lang uz \
        --endpoint rubai=http://127.0.0.1:8081 --endpoint tinyasr=http://127.0.0.1:8082 \
        --out collected-uz.json

Xizmat shartnomasi: POST /v1/audio/transcriptions (yoki /transcribe), file + language -> {"text": ...}.
Token kerak bo'lsa: STT_AUTH_TOKEN muhit o'zgaruvchisi (Bearer).
"""
import argparse
import json
import mimetypes
import os
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

AUDIO_EXT = {".wav", ".mp3", ".m4a", ".ogg", ".flac", ".webm"}
PATHS = ["/v1/audio/transcriptions", "/transcribe"]


def multipart(fields: dict, filename: str, data: bytes, mime: str):
    b = uuid.uuid4().hex
    parts = []
    for k, v in fields.items():
        parts.append(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode())
    parts.append(f'--{b}\r\nContent-Disposition: form-data; name="file"; filename="{filename}"\r\n'
                 f'Content-Type: {mime}\r\n\r\n'.encode() + data + b"\r\n")
    parts.append(f"--{b}--\r\n".encode())
    return b"".join(parts), f"multipart/form-data; boundary={b}"


def call(base: str, path: Path, lang: str, token: str):
    mime = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
    data = path.read_bytes()
    last = None
    for p in PATHS:
        body, ctype = multipart({"language": lang, "response_format": "json"}, path.name, data, mime)
        req = urllib.request.Request(base.rstrip("/") + p, data=body, method="POST",
                                     headers={"Content-Type": ctype, "Authorization": f"Bearer {token or 'not-needed'}"})
        t = time.perf_counter()
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                js = json.loads(r.read().decode("utf-8"))
            return {"text": (js.get("text") or "").strip(), "sec": time.perf_counter() - t, "error": None}
        except urllib.error.HTTPError as e:
            last = f"HTTP {e.code}: {e.read().decode('utf-8', 'replace')[:200]}"
            if e.code != 404:
                break
        except Exception as e:  # noqa: BLE001
            last = f"{type(e).__name__}: {e}"
            break
    return {"text": "", "sec": 0.0, "error": last}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--audio", required=True)
    ap.add_argument("--lang", default="uz", choices=["uz", "ru"])
    ap.add_argument("--endpoint", action="append", required=True, help="nom=URL (bir necha marta)")
    ap.add_argument("--out", default="collected.json")
    ap.add_argument("--warmup", type=int, default=1, help="o'lchashdan oldin shuncha qo'shimcha chaqiruv (model isishi uchun)")
    a = ap.parse_args()

    files = sorted(p for p in Path(a.audio).iterdir() if p.suffix.lower() in AUDIO_EXT)
    if not files:
        raise SystemExit(f"{a.audio} ichida audio yo'q")
    token = os.getenv("STT_AUTH_TOKEN", "")
    eps = [e.split("=", 1) for e in a.endpoint]
    result = {"lang": a.lang, "files": {}, "endpoints": [n for n, _ in eps]}

    for name, url in eps:  # birinchi chaqiruv sekin bo'ladi (model xotiraga yuklanadi) — o'lchovga kirmasin
        for _ in range(a.warmup):
            call(url, files[0], a.lang, token)

    for f in files:
        ref = f.with_suffix(".txt")
        row = {"ref": ref.read_text(encoding="utf-8").strip() if ref.exists() else None, "out": {}}
        for name, url in eps:
            row["out"][name] = call(url, f, a.lang, token)
            o = row["out"][name]
            print(f"{f.name:30s} {name:10s} {o['sec']:6.1f}s  {o['error'] or o['text'][:70]}")
        result["files"][f.name] = row
    Path(a.out).write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nYig'ildi: {a.out}. Endi:  node score.mjs {a.out}")


if __name__ == "__main__":
    main()
