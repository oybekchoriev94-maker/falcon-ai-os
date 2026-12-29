# -*- coding: utf-8 -*-
"""
Telegram Mini App'da kiritilgan yuz rasmlarini kamera bazasiga ko'chirish.

Xodim telefonida yuzini kiritadi -> platforma rasmni saqlaydi -> bu modul
har daqiqada yangilarini olib, faces/<F.I.Sh.>/ papkasiga qo'yadi. agent.py
papka o'zgarganini sezib, bazani o'zi yangilaydi.

Himoya:
  - rasmda yuz topilmasa, qo'shilmaydi;
  - yuz bazadagi BOSHQA odamga o'xshasa (birov o'rniga kiritgan bo'lsa),
    qo'shilmaydi va jurnalga yoziladi;
  - faqat o'zi qo'ygan fayllarni (ilova_*.jpg) o'chiradi, qo'lda
    qo'yilgan rasmlarga tegmaydi.
"""
import base64
import json
import os
import re
import threading
import time

import cv2
import numpy as np
import requests

PREFIX = "ilova_"
SAME_STAFF_MIN = 0.40      # bir kiritishdagi rasmlar bir odamniki ekaniga ishonch


def safe_folder(name):
    name = re.sub(r'[\\/:*?"<>|\x00-\x1f]', " ", str(name or ""))
    return re.sub(r"\s+", " ", name).strip(" .")


class FaceSync:
    def __init__(self, cfg, faces_mod, data_dir, log=print, engine=None):
        s = cfg["server"]
        self.url = s["url"].rstrip("/") + "/api/attendance/staff-faces"
        self.headers = {"X-Kiosk-Token": (s.get("device_token") or "").strip()}
        self.timeout = s.get("timeout_sec", 15)
        self.interval = s.get("face_sync_sec", 60)
        self.faces_mod = faces_mod
        self.faces_dir = faces_mod.FACES_DIR
        self.manifest_path = os.path.join(data_dir, "face_sync.json")
        self.log = log
        self.engine = engine       # alohida nusxa: cv2 modeli oqimlararo xavfsiz emas
        self.manifest = self._load()

    def _load(self):
        try:
            with open(self.manifest_path, encoding="utf-8") as f:
                return json.load(f)
        except (OSError, ValueError):
            return {}

    def _save(self):
        tmp = self.manifest_path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(self.manifest, f, ensure_ascii=False)
        os.replace(tmp, self.manifest_path)

    def _get(self, path=""):
        r = requests.get(self.url + path, headers=self.headers, timeout=self.timeout)
        r.raise_for_status()
        return r.json()

    def _embed(self, img):
        found = self.engine.detect(img)
        if len(found) == 0:
            return None
        return self.engine.embed(img, max(found, key=lambda f: f[2] * f[3]))

    def _check(self, folder, blobs):
        """(yaroqli rasmlar, rad etish sababi)."""
        good, first = [], None
        for blob in blobs:
            img = cv2.imdecode(np.frombuffer(blob, np.uint8), cv2.IMREAD_COLOR)
            feat = self._embed(img) if img is not None else None
            if feat is None:
                continue
            if first is None:
                first = feat
            elif float(first @ feat) < SAME_STAFF_MIN:
                continue
            good.append(blob)
        if first is None:
            return [], "rasmda yuz topilmadi"
        mat, names, _ = self.faces_mod.load_db()
        if mat is not None:
            for sim, name in zip(mat @ first, names):
                if name != folder and float(sim) >= self.engine.cosine_thresh:
                    return [], f"yuzi bazadagi boshqa odamga o'xshaydi: {name} ({float(sim):.2f})"
        return good, None

    def _remove_files(self, folder):
        path = os.path.join(self.faces_dir, folder)
        if not folder or not os.path.isdir(path):
            return
        for f in os.listdir(path):
            if f.startswith(PREFIX):
                os.unlink(os.path.join(path, f))
        if not os.listdir(path):
            os.rmdir(path)

    def _install(self, folder, blobs):
        path = os.path.join(self.faces_dir, folder)
        os.makedirs(path, exist_ok=True)
        for i, blob in enumerate(blobs, 1):
            dst = os.path.join(path, f"{PREFIX}{i}.jpg")
            with open(dst + ".part", "wb") as f:
                f.write(blob)
            os.replace(dst + ".part", dst)

    def run_once(self):
        """Bitta tekshiruv. Qo'shilgan xodimlar sonini qaytaradi."""
        staff = [s for s in self._get()["staff"] if s.get("face_enrolled")]
        current = {str(s["id"]) for s in staff}
        added = 0

        # Administrator tozalagan yoki ishdan bo'shagan xodim bazadan chiqadi
        for sid in [k for k in self.manifest if k not in current]:
            self._remove_files(self.manifest[sid].get("folder"))
            self.log(f"Yuz bazadan olindi: {self.manifest[sid].get('folder')}")
            del self.manifest[sid]
            self._save()

        for s in staff:
            sid, version, folder = str(s["id"]), s.get("face_enrolled_at"), safe_folder(s.get("full_name"))
            old = self.manifest.get(sid)
            if not folder or (old and old["version"] == version and old["folder"] == folder):
                continue
            blobs = [base64.b64decode(p) for p in self._get(f"/{sid}/photos")["photos"]]
            if self.engine is None:
                self.engine = self.faces_mod.FaceEngine(log=lambda *a: None)
            good, reason = self._check(folder, blobs)
            if old:
                self._remove_files(old["folder"])
            if reason:
                self.log(f"Yuz qo'shilmadi: {folder} — {reason}")
            else:
                self._install(folder, good)
                added += 1
                self.log(f"Ilovadan yangi yuz: {folder} ({len(good)} ta rasm)")
            self.manifest[sid] = {"version": version, "folder": folder, "ok": not reason, "reason": reason}
            self._save()
            if added:
                # Keyingi xodim yangi bazaga qarshi tekshirilishi uchun kutamiz
                break
        return added

    def loop(self):
        while True:
            wait = self.interval
            try:
                if self.run_once():
                    wait = 12          # navbatda yana bo'lsa, tez davom etamiz
            except Exception as e:
                self.log(f"Yuzlarni yangilashda xato: {e}")
            time.sleep(wait)

    def start(self):
        threading.Thread(target=self.loop, daemon=True).start()
