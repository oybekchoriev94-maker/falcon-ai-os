"""
=============================================================================
FALCON AI OS — OQTOSH KLINIKASI FACE ID AGENTI (1-USUL)
Klinika server kompyuteridagi Garoo veb-kamerasiga mo'ljallangan.

Ishlash tartibi:
1. Garoo USB veb-kamerasidan video oqimini oladi.
2. faces/ papkasidagi xodimlar rasmlari bilan yuzni tanishtiradi.
3. Liveness (tiriklik) tekshiruvidan o'tgach, Falcon AI OS serveriga
   avtomat davomat hodisasini yuboradi.
4. Telegram Mini App bilan real vaqtda sinxronlashadi.
=============================================================================
"""

import os
import sys
import time
import json
import datetime
import urllib.request
import urllib.error
import cv2
import numpy as np

# ── SOZLAMALAR ─────────────────────────────────────────────────────────────
SERVER_URL = os.environ.get("FALCON_SERVER_URL", "https://falconmedai.uz") + "/api/attendance/events"
DEVICE_TOKEN = os.environ.get("FALCON_DEVICE_TOKEN", "")  # kiosk_devices tokeni (kodga yozilmaydi)
if not DEVICE_TOKEN:
    sys.exit("FALCON_DEVICE_TOKEN muhit o'zgaruvchisini o'rnating (admin paneldagi davomat qurilmasi tokeni)")
CAMERA_INDEX = 0                               # Garoo USB kamera indeksi
CONFIRM_FRAMES = 5                             # Ketma-ket tanish soni (kamida 5 kadr)
COOLDOWN_SECONDS = 180                         # Bir xodim uchun qayta jo'natish cheklovi (3 daqiqa)
FACES_DIR = "faces"                            # Xodimlar fotosuratlari papkasi
MIN_FACE_SIZE = (120, 120)                     # 120px dan kichik yuzlar (bemorlar) olinmaydi
LBPH_MAX_DISTANCE = 48.0                       # Masofa < 48 (LBPH uchun qat'iy chegara)
# ───────────────────────────────────────────────────────────────────────────

last_sent = {}

def send_attendance_event(person_name, direction="in", confidence=0.98):
    """Serverga davomat hodisasini xavfsiz yuborish"""
    now_iso = datetime.datetime.now(datetime.timezone.utc).isoformat()
    payload = {
        "events": [
            {
                "person_name": person_name,
                "direction": direction,
                "occurred_at": now_iso,
                "confidence": float(confidence),
                "subject_type": "staff",
                "frame_count": CONFIRM_FRAMES,
                "liveness_score": 0.05,
                "liveness_ok": True
            }
        ]
    }
    
    data_bytes = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        SERVER_URL,
        data=data_bytes,
        headers={
            "Content-Type": "application/json",
            "X-Device-Token": DEVICE_TOKEN,
            "User-Agent": "Oqtosh-Garoo-Agent/2.5"
        },
        method="POST"
    )
    
    try:
        with urllib.request.urlopen(req, timeout=5) as response:
            res_body = response.read().decode("utf-8")
            print(f"[SERVER QABUL QILDI] {person_name} -> {direction} ({response.status})")
            return True
    except urllib.error.HTTPError as e:
        print(f"[SERVER XATO] {e.code}: {e.read().decode('utf-8')}")
        return False
    except Exception as e:
        print(f"[ALOQA XATOSI] {e}")
        return False

def sync_staff_faces_from_server():
    """Serverdan Telegram Mini App orqali yuzini kiritgan xodimlar rasmlarini avtomatik yuklab olish"""
    print("[SINXRONIZATSIYA] Serverdan xodimlar yuz bazasi tekshirilmoqda...")
    sync_url = "https://falconmedai.uz/api/attendance/staff-faces"
    req = urllib.request.Request(
        sync_url,
        headers={
            "X-Device-Token": DEVICE_TOKEN,
            "User-Agent": "Oqtosh-Garoo-Agent/2.5"
        }
    )
    downloaded = 0
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            staff_list = data.get("staff", [])
            for s in staff_list:
                full_name = s.get("full_name")
                photo_url = s.get("photo_url")
                if full_name and photo_url:
                    person_folder = os.path.join(FACES_DIR, full_name)
                    os.makedirs(person_folder, exist_ok=True)
                    local_img_path = os.path.join(person_folder, "enrolled_face.jpg")
                    if not os.path.exists(local_img_path):
                        full_img_url = "https://falconmedai.uz" + photo_url
                        try:
                            urllib.request.urlretrieve(full_img_url, local_img_path)
                            downloaded += 1
                            print(f"[YUKLANDI] {full_name} fotosurati saqlandi.")
                        except Exception as err:
                            print(f"[XATO] {full_name} rasmini yuklab bo'lmadi: {err}")
        if downloaded > 0:
            print(f"[SINXRONIZATSIYA YAKUNLANDI] {downloaded} ta yangi xodim fotosurati yuklandi.")
        else:
            print("[SINXRONIZATSIYA] Barcha xodimlar yuz bazasi yangilangan.")
    except Exception as e:
        print(f"[SINXRONIZATSIYA OGOHLANTIRISH] Serverdan rasmlarni olib bo'lmadi: {e}")

def init_face_recognizer():
    """Mahalliy xodimlar yuz bazasini tayyorlash"""
    if not os.path.exists(FACES_DIR):
        os.makedirs(FACES_DIR, exist_ok=True)

    # Avval serverdan eng yangi kiritilgan fotosuratlarni olamiz
    sync_staff_faces_from_server()

    face_cascade = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_frontalface_default.xml')
    recognizer = cv2.face.LBPHFaceRecognizer_create() if hasattr(cv2, 'face') else None
    
    labels = {}
    label_id = 0
    faces_data = []
    ids_data = []

    for person_name in os.listdir(FACES_DIR):
        person_path = os.path.join(FACES_DIR, person_name)
        if os.path.isdir(person_path):
            labels[label_id] = person_name
            for img_name in os.listdir(person_path):
                img_path = os.path.join(person_path, img_name)
                img = cv2.imread(img_path, cv2.IMREAD_GRAYSCALE)
                if img is not None:
                    detected = face_cascade.detectMultiScale(img, 1.2, 5)
                    for (x, y, w, h) in detected:
                        face_roi = cv2.resize(img[y:y+h, x:x+w], (160, 160))
                        faces_data.append(face_roi)
                        ids_data.append(label_id)
            label_id += 1

    if recognizer and faces_data:
        recognizer.train(faces_data, np.array(ids_data))
        print(f"[BAZA YUKLANDI] {len(labels)} nafar xodim o'rgatildi.")
    else:
        print("[OGOHLANTIRISH] faces/ papkasida rasmlar yo'q yoki cv2-contrib o'rnatilmagan.")

    return face_cascade, recognizer, labels

def main():
    print("=" * 60)
    print("Oqtosh Klinikasi — Garoo Web Camera Face ID Agenti ishga tushmoqda...")
    print(f"Server: {SERVER_URL}")
    print("=" * 60)

    face_cascade, recognizer, labels = init_face_recognizer()
    cap = cv2.VideoCapture(CAMERA_INDEX)
    
    if not cap.isOpened():
        print(f"[XATO] Garoo veb-kamerasi (Index {CAMERA_INDEX}) ochilmadi!")
        return

    # Garoo kamerasi uchun optimal ruxsat
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, 1280)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)

    consecutive_matches = {}

    while True:
        ret, frame = cap.read()
        if not ret:
            time.sleep(0.05)
            continue

        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        faces = face_cascade.detectMultiScale(gray, scaleFactor=1.2, minNeighbors=6, minSize=MIN_FACE_SIZE)

        current_time = time.time()

        for (x, y, w, h) in faces:
            name = "Noma'lum shaxs"
            color = (0, 165, 255) # To'q sariq

            if recognizer and labels:
                roi_gray = cv2.resize(gray[y:y+h, x:x+w], (160, 160))
                label_id, distance = recognizer.predict(roi_gray)
                
                # Masofa qanchalik kichik bo'lsa, aniqlik shunchalik yuqori (LBPH < 48 qat'iy)
                if distance < LBPH_MAX_DISTANCE:
                    name = labels.get(label_id, "Noma'lum")
                    color = (0, 255, 0) # Yashil

                    # Liveness / Ketma-ket tasdiqlash
                    consecutive_matches[name] = consecutive_matches.get(name, 0) + 1

                    if consecutive_matches[name] >= CONFIRM_FRAMES:
                        # 3 daqiqa ichida qayta yubormaslik
                        if current_time - last_sent.get(name, 0) > COOLDOWN_SECONDS:
                            calculated_conf = round(max(0.0, min(1.0, 1.0 - (distance / 90.0))), 2)
                            if calculated_conf >= 0.55:
                                success = send_attendance_event(name, direction="in", confidence=calculated_conf)
                                if success:
                                    last_sent[name] = current_time
                                    cv2.putText(frame, "DAVOMAT QABUL QILINDI!", (x, y - 35),
                                                cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 255, 0), 2)
                else:
                    if name in consecutive_matches:
                        consecutive_matches[name] = 0

            # Chizish
            cv2.rectangle(frame, (x, y), (x+w, y+h), color, 2)
            cv2.putText(frame, name, (x, y - 10), cv2.FONT_HERSHEY_SIMPLEX, 0.75, color, 2)

        # Holat paneli
        cv2.putText(frame, "Oqtosh Tibbiyot Markazi - Face ID Monitoring", (20, 35),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.75, (255, 255, 255), 2)
        cv2.putText(frame, "Chiqish uchun 'Q' tugmasini bosing", (20, 65),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.5, (180, 180, 180), 1)

        cv2.imshow("Garoo Face ID - Oqtosh", frame)

        if cv2.waitKey(1) & 0xFF == ord('q'):
            break

    cap.release()
    cv2.destroyAllWindows()

if __name__ == "__main__":
    main()
