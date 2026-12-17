# Oqtosh klinikasi — VPS'dan klinikaning Ubuntu serveriga to'liq ko'chish rejasi

Qaror: VPS (Hetzner) to'lanmagan va ishlatilmaydi. Platforma butunlay klinikaning
doim yoqilgan Ubuntu kompyuterida ishlaydi. Texnik qo'llanma:
[lokal-ornatish-qollanmasi.md](lokal-ornatish-qollanmasi.md).

## Boshlang'ich holat (aniq, taxmin emas)

| Narsa | Holat |
|---|---|
| VPS 167.233.44.193 | o'chiq, qaytarilmaydi |
| VPS'dagi bemor/qabul/to'lov ma'lumotlari | **yo'qolgan deb hisoblanadi** (off-site zaxira bo'lmagan). Hetzner'da snapshot/backup topilsa — qaytarish mumkin, aks holda yo'q |
| Klinika bo'yicha qayta tiklanadigan ma'lumot | xizmatlar (601), palatalar (44), jarrohlik (35), shifokorlar jadvali — `local-seed-clinic.js` orqali; xodimlar — `seed_oqtosh_staff.js`; shifokor loginlari — Sozlamalar yoki `bulk-doctor-logins.js` |
| STT / TTS / Ollama | klinikaning o'sha Ubuntu GPU kompyuterida (STT :8081, TTS :8082) |

**Klinikaga ochiq aytiladi:** eski bemor tarixi qaytmaydi; yangi tizim toza boshlanadi.
Eski ma'lumot kerak bo'lsa — qog'oz/Excel arxividan qo'lda kiritiladi.

## Muhim topilmalar (kod o'rganilgach)

1. **Telegram bemor boti polling bilan ishlaydi** (`server.js`: `patientBot.launch()`), ya'ni
   bot buyruqlari ochiq manzilsiz ham ishlaydi. Webhook o'rnatish polling'ni uzib qo'yadi
   (haqiqiy serverda `409: terminated by setWebhook request` chiqdi). Ochiq HTTPS manzil
   (**Cloudflare Tunnel** + domen) faqat **Mini App** va **Payme/Click callback'lari** uchun kerak.
   `/api/patient-bot/webhook` — alohida chatbot yo'li, polling bilan almashmaydi.
2. VPS'ning tokenlari endi band emas, shuning uchun bot tokenlarini lokal serverga
   qo'yish mumkin (ikki joyda bir token muammosi yo'q — VPS o'chgan).
3. `backend/routes/kiosk.js` `PUBLIC_URL` bo'lmasa `falconmedai.uz` ga tushadi — lokalda
   `PUBLIC_URL` albatta `.env`da bo'ladi.
4. `agent/attendance/config.json` (Garoo davomat agenti) va planshetlardagi kiosk
   manzili `falconmedai.uz`ga qaratilgan — yangi manzilga o'zgartiriladi.
5. Mikrofon (AI Scribe) va kamera (Face ID) faqat HTTPS'da ishlaydi → ichki Caddy
   sertifikati har bir ish kompyuteriga o'rnatiladi (yoki Cloudflare domeni orqali kirilsa,
   haqiqiy sertifikat bo'ladi va hech narsa o'rnatish shart emas).
6. `Caddyfile.local` sinab ko'rildi: HTTPS ishlaydi. Poydevor sinovida db, migratsiyalar,
   app, frontend, zaxira konteyneri va seed skripti ishladi.
7. **Ilova HTTP'ni HTTPS'ga yo'naltiradi.** Cloudflare Tunnel `http://127.0.0.1:80` ga ulansa,
   Caddy `X-Forwarded-Proto`ni `http` qiladi va cheksiz yo'naltirish sikli chiqadi. Tunnel
   `https://127.0.0.1:443` (`noTLSVerify`) ga ulanishi shart. TV/kiosk ham HTTPS manzil.
8. **Haqiqiy o'rnatish tajribasi (klinika serveri):** serverda eski `/opt/falcon-app` stegi
   bo'sh bazada ishlab turgan edi. `COMPOSE_PROJECT_NAME=falcon-app` bilan yangilanganda
   baza hajmi, tarmoq va STT ko'prigi (`172.23.0.1:8081`) saqlandi, eski `.env` dagi to'lov
   kalitlari va tokenlar o'tdi. Qarang: lokal-ornatish-qollanmasi.md, 3.2.

## Bosqichlar

### 1-kun. Tayyorgarlik (klinikada, ~2 soat)
- [ ] Ubuntu 22.04/24.04, NVIDIA drayver (`nvidia-smi`), ≥16 GB RAM, ≥100 GB bo'sh joy.
- [ ] Routerda serverga **doimiy IP** (DHCP reservation).
- [ ] BIOS: "AC Power Recovery = Power On"; UPS ulangan.
- [ ] Tashqi USB/HDD zaxira disk ulangan va doimiy ulanish nuqtasiga (`/mnt/backup`) o'rnatilgan (`fstab`).
- [ ] Docker + git o'rnatilgan, repo `~/falcon-ai-os` ga klonlangan.

### 1-kun. O'rnatish (~1–2 soat, birinchi build uzoq)
1. `docker run --rm -v "$PWD:/w" -w /w node:22-alpine node scripts/local-init-env.js --host <server IP>`
   — parollar ekranga **bir marta** chiqadi, darrov yozib oling.
2. `.env`: `WHISPER_URL=http://<server IP>:8081`, `BACKUP_COPY_DIR=/mnt/backup/falcon`.
3. `ollama pull qwen2.5:7b`, `OLLAMA_HOST=0.0.0.0`.
4. `docker compose up -d --build`
5. `docker compose run --rm db-bootstrap node scripts/local-seed-clinic.js --name "Oqtosh Klinikasi"`
6. `seed_oqtosh_staff.js` / shifokor loginlari.
7. **Zaxirani darrov tekshirish:** `ls /mnt/backup/falcon`, Admin → "Tizim holati".
8. **Tiklashni bir marta sinab ko'rish:** `scripts/restore-pg.sh` (test bazaga).

### 2-kun. Ochiq manzil (Telegram, to'lov uchun)
- [ ] Domen (masalan `falconmedai.uz` DNS'ini Cloudflare'ga o'tkazish) + Cloudflare Tunnel (`cloudflared`) → `https://<domen>` → serverdagi Caddy.
- [ ] `.env`: `PUBLIC_URL=https://<domen>`, bot tokenlari, `TELEGRAM_PATIENT_WEBHOOK_SECRET`; frontend qayta build (`up -d --build`).
- [ ] Bot tokenini `.env` ga yozish, `docker compose up -d app`. **`setWebhook` kerak emas** (bot polling'da).
- [ ] BotFather → Menu Button → `https://<domen>/tma.html` (Mini App).
- [ ] Payme/Click kabinetida callback manzilini yangilash.
- Bu bosqich **ixtiyoriy emas**, agar klinikaga bot/Mini App/onlayn to'lov kerak bo'lsa.

### 3-kun. Klinikada qabul sinovi
Kirish (ceo/admin/qabulxona/kassir/shifokor), bemor → navbat → qabul → to'lov, AI Scribe,
Face ID, navbat TV (`/queue-tv.html?token=...` — **TV tokenini yangilash**), kiosk,
Garoo davomat agenti (`config.json` manzili + `FALCON_DEVICE_TOKEN`), UzQr.
Seed parollarini almashtirish; shifokorlar birinchi kirishda parol almashtiradi.

### 4-kun. Topshirish
- Klinika rahbariga: serverga kirish, `.env` nusxasi (alohida, xavfsiz), parollar.
- O'qitish: [oqtosh_topshirish_va_oqitish_reja.md](../oqtosh_topshirish_va_oqitish_reja.md).
- Kundalik: `docker compose ps`, zaxira diskini haftada bir tekshirish, elektr o'chsa o'zi ko'tariladi.
- Yangilash tartibi: `git pull && docker compose up -d --build` (faqat sizning nazoratingizda).

## Xavflar va oldini olish

| Xavf | Chora |
|---|---|
| Serverning yagona diski buzilsa — hamma narsa yo'qoladi (VPS'da shunday bo'lgan) | tashqi disk zaxirasi + oyiga bir marta boshqa joyga (flesh/bulut) nusxa; tiklash sinovi |
| Elektr o'chishi | UPS + AC Power Recovery; Postgres 60 s `stop_grace_period` |
| Internet uzilsa | ichki ish davom etadi (STT/LLM lokal); faqat Telegram/onlayn to'lov to'xtaydi |
| Disk to'lishi (VPS'da bo'lgan) | `docker builder prune -af` har yangilashdan keyin, 100 GB bo'sh joy |
| Parol/`.env` yo'qolishi | `.env` nusxasi klinika rahbarida muhrlangan konvertda |

## Sizdan kerak bo'lgan qarorlar
1. Telegram bot / Mini App / Payme-Click klinikaga hozir kerakmi? (kerak bo'lsa 2-kun majburiy)
2. Domen: `falconmedai.uz` egasi kim va uni Cloudflare'ga o'tkazish mumkinmi?
3. Serverning aniq xarakteristikasi (RAM, disk) va IP manzili.
