# -*- coding: utf-8 -*-
"""python -m unittest test_face_sync  (kamera va internet kerak emas)"""
import base64
import os
import tempfile
import types
import unittest

import cv2
import numpy as np

import face_sync


def jpg(v):
    return cv2.imencode(".jpg", np.full((40, 40, 3), v, np.uint8))[1].tobytes()


class Engine:
    """Rasm yorqinligi = odam: 40 -> A, 120 -> B, 0 -> yuz yo'q."""
    cosine_thresh = 0.58

    def detect(self, img):
        return [] if img.mean() < 10 else [np.array([0, 0, 40, 40], np.float32)]

    def embed(self, img, row):
        return np.array([1, 0] if img.mean() < 80 else [0, 1], np.float32)


class FaceSyncTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.faces = os.path.join(self.tmp.name, "faces")
        os.makedirs(self.faces)
        self.db = (None, [], "")
        self.staff, self.photos, self.logs = [], {}, []
        mod = types.SimpleNamespace(FACES_DIR=self.faces, load_db=lambda: self.db)
        cfg = {"server": {"url": "http://x", "device_token": "t"}}
        self.sync = face_sync.FaceSync(cfg, mod, self.tmp.name, log=self.logs.append, engine=Engine())
        self.sync._get = lambda path="": ({"photos": [base64.b64encode(p).decode() for p in self.photos[path.split("/")[1]]]}
                                          if path else {"staff": self.staff})

    def tearDown(self):
        self.tmp.cleanup()

    def add(self, sid, name, photos, version="1"):
        self.staff = [s for s in self.staff if s["id"] != sid]
        self.staff.append({"id": sid, "full_name": name, "face_enrolled": True, "face_enrolled_at": version})
        self.photos[sid] = photos

    def files(self, name):
        p = os.path.join(self.faces, name)
        return sorted(os.listdir(p)) if os.path.isdir(p) else None

    def test_yangi_xodim_qoshiladi_va_takrorlanmaydi(self):
        self.add("1", "Алиев Вали", [jpg(40), jpg(42)])
        self.assertEqual(self.sync.run_once(), 1)
        self.assertEqual(self.files("Алиев Вали"), ["ilova_1.jpg", "ilova_2.jpg"])
        self.assertEqual(self.sync.run_once(), 0)

    def test_boshqa_odam_yuzi_rad_etiladi(self):
        self.db = (np.array([[1, 0]], np.float32), ["Каримова Нигора"], "")
        self.add("1", "Алиев Вали", [jpg(40)])
        self.assertEqual(self.sync.run_once(), 0)
        self.assertIsNone(self.files("Алиев Вали"))
        self.assertIn("Каримова Нигора", self.logs[-1])

    def test_oz_eski_rasmi_togri_kelmaydi_deb_hisoblanmaydi(self):
        self.db = (np.array([[1, 0]], np.float32), ["Алиев Вали"], "")
        self.add("1", "Алиев Вали", [jpg(40)])
        self.assertEqual(self.sync.run_once(), 1)

    def test_yuzsiz_va_begona_rasm_olinmaydi(self):
        self.add("1", "A", [jpg(0)])
        self.assertEqual(self.sync.run_once(), 0)
        self.add("2", "B", [jpg(40), jpg(120)])
        self.assertEqual(self.sync.run_once(), 1)
        self.assertEqual(self.files("B"), ["ilova_1.jpg"])

    def test_tozalangan_xodim_ochiriladi_qolda_qoyilgani_qoladi(self):
        self.add("1", "A", [jpg(40)])
        self.sync.run_once()
        open(os.path.join(self.faces, "A", "qolda.png"), "wb").close()
        self.staff = []
        self.sync.run_once()
        self.assertEqual(self.files("A"), ["qolda.png"])

    def test_papka_nomi_xavfsiz(self):
        self.assertEqual(face_sync.safe_folder("../a/b\\c:d"), "a b c d")


if __name__ == "__main__":
    unittest.main()
