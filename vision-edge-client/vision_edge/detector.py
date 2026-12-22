"""RTSP video oqimi + odam aniqlash (YOLOv8, GPU).

Har bir kamera o'z fonda ishlaydigan o'qish thread'iga ega (faqat
ENG SO'NGGI kadrni saqlaydi — RTSP bufer kechikishini oldini olish
uchun eski kadrlar tashlanadi). Aniqlashning o'zi BITTA umumiy model
bilan navbat asosida ishlaydi — GPU xotirasi bir nechta nusxaga
sarflanmasin.
"""
from __future__ import annotations

import logging
import os
import threading
import time
from dataclasses import dataclass

import cv2
import numpy as np
import requests
from requests.auth import HTTPDigestAuth

# RTSP rejimida UDP paket yo'qotishini oldini olish (TCP) va osilib qolmaslik (timeout)
os.environ.setdefault("OPENCV_FFMPEG_CAPTURE_OPTIONS", "rtsp_transport;tcp|stimeout;5000000")

logger = logging.getLogger("vision_edge.detector")

PERSON_CLASS_ID = 0  # COCO datasetda 'person' = 0 (ultralytics standart)
RECONNECT_DELAY_SECONDS = 5


class CameraStream:
    """Fonda RTSP'dan o'qiydi, faqat oxirgi kadrni saqlaydi."""

    def __init__(self, camera_id: str, rtsp_url: str):
        self.camera_id = camera_id
        self._rtsp_url = rtsp_url
        self._frame: np.ndarray | None = None
        self.last_ok_at: float | None = None  # oxirgi muvaffaqiyatli kadr (time.time())
        self._lock = threading.Lock()
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._run, daemon=True, name=f"cam-{camera_id}")

    def start(self) -> None:
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()

    def _run(self) -> None:
        while not self._stop.is_set():
            cap = cv2.VideoCapture(self._rtsp_url)
            if not cap.isOpened():
                logger.warning("[%s] RTSP ochilmadi, %ss dan keyin qayta urinish", self.camera_id, RECONNECT_DELAY_SECONDS)
                time.sleep(RECONNECT_DELAY_SECONDS)
                continue
            logger.info("[%s] RTSP ulandi", self.camera_id)
            while not self._stop.is_set():
                ok, frame = cap.read()
                if not ok:
                    logger.warning("[%s] kadr o'qilmadi, qayta ulanmoqda", self.camera_id)
                    break
                with self._lock:
                    self._frame = frame
                self.last_ok_at = time.time()
            cap.release()
            if not self._stop.is_set():
                time.sleep(RECONNECT_DELAY_SECONDS)

    def latest_frame(self) -> np.ndarray | None:
        with self._lock:
            return None if self._frame is None else self._frame.copy()


class SnapshotStream:
    """Har bir kameradan vaqti-vaqti bilan bitta JPEG kadr oladi (ISAPI).

    CameraStream bilan bir xil interfeys (start/stop/latest_frame). Doimiy
    oqim ochmaydi, shuning uchun bitta DVR dan ko'p kanal o'qilganda ham
    DVR ning RTSP chegarasiga tushmaydi.
    """

    def __init__(self, camera_id: str, url: str, user: str, password: str,
                 interval: float, start_delay: float = 0.0):
        self.camera_id = camera_id
        self._url = url
        self._auth = HTTPDigestAuth(user, password)
        self._interval = interval
        self._start_delay = start_delay
        self._frame: np.ndarray | None = None
        self.last_ok_at: float | None = None  # oxirgi muvaffaqiyatli kadr (time.time())
        self._lock = threading.Lock()
        self._stop = threading.Event()
        self._fail_logged = False
        self._thread = threading.Thread(target=self._run, daemon=True, name=f"snap-{camera_id}")

    def start(self) -> None:
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()

    def _run(self) -> None:
        # Kameralar bir vaqtda emas, ketma-ket so'rasin (DVR ga to'lqin bo'lmasin)
        self._stop.wait(self._start_delay)
        session = requests.Session()
        session.auth = self._auth
        while not self._stop.is_set():
            try:
                resp = session.get(self._url, timeout=8)
                if resp.status_code == 200 and resp.content:
                    img = cv2.imdecode(np.frombuffer(resp.content, np.uint8), cv2.IMREAD_COLOR)
                    if img is not None:
                        with self._lock:
                            self._frame = img
                        self.last_ok_at = time.time()
                        if self._fail_logged:
                            logger.info("[%s] snapshot tiklandi", self.camera_id)
                            self._fail_logged = False
                    else:
                        self._warn("JPEG o'qilmadi")
                else:
                    self._warn(f"HTTP {resp.status_code}")
            except requests.RequestException as e:
                self._warn(f"so'rov xatosi: {type(e).__name__}")
            self._stop.wait(self._interval)

    def _warn(self, reason: str) -> None:
        # Har bir muvaffaqiyatsizlikni emas, faqat birinchisini yozadi (log to'lib ketmasin)
        if not self._fail_logged:
            logger.warning("[%s] snapshot olinmadi: %s", self.camera_id, reason)
            self._fail_logged = True

    def latest_frame(self) -> np.ndarray | None:
        with self._lock:
            return None if self._frame is None else self._frame.copy()


@dataclass
class PersonDetection:
    found: bool
    confidence: float = 0.0
    bbox: tuple | None = None


class PersonDetector:
    def __init__(self, model_path: str, device: str, conf_threshold: float):
        from ultralytics import YOLO  # import shu yerda — modul yuklanishi sekin

        self._model = YOLO(model_path)
        self._device = device
        self._conf_threshold = conf_threshold
        self.model_version = f"{model_path}@{device}"

    def detect(self, frame: np.ndarray) -> PersonDetection:
        results = self._model.predict(
            frame, device=self._device, classes=[PERSON_CLASS_ID],
            conf=self._conf_threshold, verbose=False,
        )
        if not results:
            return PersonDetection(found=False)
        boxes = results[0].boxes
        if boxes is None or len(boxes) == 0:
            return PersonDetection(found=False)
        best_idx = int(boxes.conf.argmax())
        confidence = float(boxes.conf[best_idx])
        bbox = tuple(float(x) for x in boxes.xyxy[best_idx].tolist())
        return PersonDetection(found=True, confidence=confidence, bbox=bbox)
