# Falcon AI OS — klinikaning lokal kompyuterida ishga tushirish qo'llanmasi

Bu qo'llanma VPS (Hetzner) ishlamay qolganda yoki klinika platformani o'z
serverida yuritmoqchi bo'lganda ishlatiladi. Hammasi Docker Compose orqali.

> **Muhim:** lokal o'rnatish **bo'sh baza** bilan boshlanadi. Eski
> bemorlar/qabullar ma'lumoti faqat VPS diskida (yoki sizda dump bo'lsa, u
> orqali) mavjud. Dump yo'q bo'lsa — yangi klinika sifatida boshlanadi.

## 0. Avval VPS'ni tiklab ko'ring

Lokalga o'tishdan oldin Hetzner Cloud Console'da serverni tekshiring:

1. Server holati (Off bo'lsa — **Power on**; qotgan bo'lsa — **Reset**).
2. **Hech qachon "Rebuild" yoki "Rescue → reset" bosmang** — disk o'chib ketadi.
3. Snapshots / Backups bo'limida nusxa bormi — qarang. Bo'lsa, ma'lumot saqlangan.

VPS tiklansa, lokalga o'tish shart emas.

## 1. Kerakli jihozlar

| Narsa | Tavsiya |
|---|---|
| Server | Ubuntu 22.04/24.04 (Windows + Docker Desktop ham bo'ladi, lekin barqarorligi past) |
| RAM / disk | kamida 8 GB RAM, 50 GB SSD |
| Tarmoq | routerda serverga **doimiy (static) LAN IP** biriktiring, masalan `192.168.1.10` |
| Elektr | UPS (to'satdan o'chishdan bazani saqlaydi) |
| Internet | birinchi build vaqtida kerak (npm paketlar, Google Fonts) |

## 2. O'rnatish

### 2.1. Docker va kod

```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER      # keyin qayta kiring
git clone https://github.com/<akkaunt>/falcon-ai-os.git
cd falcon-ai-os
```

### 2.2. `.env` yaratish (parollar avtomatik)

```bash
docker run --rm -v "$PWD:/w" -w /w node:22-alpine \
  node scripts/local-init-env.js --host 192.168.1.10
```

- `192.168.1.10` o'rniga serverning LAN IP'sini yozing.
- Skript tasodifiy sirlar yaratadi va **seed foydalanuvchi parollarini bir marta
  ekranga chiqaradi** — ularni darrov saqlab qo'ying.
- `.env` mavjud bo'lsa skript ustidan yozmaydi (`--force` bilan yozadi, eskisini
  `.env.backup-<vaqt>` qilib saqlaydi).
- `.env` ichida `COMPOSE_FILE=docker-compose.yml:docker-compose.local.yml`
  bor, shuning uchun oddiy `docker compose ...` ishlayveradi.
- `.env`ni **hech qachon git'ga qo'shmang**.

### 2.3. Nutq tanish (STT) — ikki variant

**A) Klinikaning GPU kompyuteri ishlayotgan bo'lsa (tavsiya):** `.env`da

```
WHISPER_URL=http://192.168.1.20:8081
WHISPER_FALLBACK_URL=
```

(IP — GPU kompyuteringiz manzili.)

**B) Shu serverda:** modelni (`rubaistt-v2-medium-ct2`, ~740 MB) GPU
kompyuterdan nusxalab `./stt-models/rubaistt-v2-medium-ct2` ga qo'ying va
barcha buyruqlarga `--profile stt-local` qo'shing. Model repoda **yo'q**.

### 2.4. Lokal LLM (Ollama)

```bash
curl -fsSL https://ollama.com/install.sh | sh
ollama pull qwen2.5:7b
```

Linux'da Docker konteyner Ollama'ga ulanishi uchun:
`sudo systemctl edit ollama` → `Environment="OLLAMA_HOST=0.0.0.0"` → restart.
`.env`da `LOCAL_ONLY=true` va `OLLAMA_URL=http://host.docker.internal:11434`
allaqachon qo'yilgan.

### 2.5. Zaxira nusxa joyi

Tashqi diskni ulang va `.env`da yo'lni bering (papka mavjud bo'lishi shart):

```
BACKUP_COPY_DIR=/mnt/backup-disk/falcon
```

`backup` konteyneri har `BACKUP_INTERVAL_HOURS` soatda `pg_dump` qiladi,
tekshiradi (`pg_restore --list`), tashqi diskka nusxalaydi va eski fayllarni
o'chiradi. Natija `backups/last-backup.json` ga yoziladi
(Admin → "Tizim holati" shuni ko'rsatadi).

### 2.6. Ishga tushirish

```bash
docker compose up -d --build
docker compose ps
```

**`--build` majburiy**: GHCR'dagi tayyor image'lar production domenini ichiga
"pishirib" qo'ygan. `.env`ga `BACKEND_IMAGE`, `FRONTEND_IMAGE`, `STT_IMAGE`
qo'shmang. Birinchi build 10–20 daqiqa olishi mumkin.

### 2.7. Klinika ma'lumotlarini kiritish

Toza bazada faqat "Default Clinic" bor va Oqtosh xizmatlari/palatalari
migratsiyalardan **kelmaydi**. Quyidagi skript tenantni qayta nomlaydi va
Oqtosh xizmat/palata ma'lumotlarini yuklaydi (qayta ishlatsa ham xavfsiz):

```bash
docker compose run --rm db-bootstrap node scripts/local-seed-clinic.js --name "Oqtosh Klinikasi"
```

### 2.8. Birinchi kirish

Brauzerda `https://192.168.1.10` oching. Foydalanuvchilar: `ceo`, `admin`,
`receptionist`, `doctor` — parollar 2.2-bosqichda chiqqan edi (`.env`dagi
`SEED_*_PASSWORD`). Kirgach parollarni almashtiring, shifokorlar uchun
Sozlamalar → "Shifokor loginlari" bo'limidan login yarating.

## 3. HTTPS sertifikatini ishonchli qilish

Mikrofon (AI Scribe) va kamera (Face ID) brauzerda faqat HTTPS yoki localhost'da
ishlaydi. Caddy o'z sertifikatini yaratadi, shuning uchun har bir klinika
kompyuterida uni bir marta ishonchli qilish kerak.

Serverda ildiz sertifikatni oling:

```bash
docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt ./caddy-root.crt
```

- **Windows:** `caddy-root.crt` ustiga ikki marta bosing → *Install Certificate* →
  *Local Machine* → *Trusted Root Certification Authorities*. Brauzerni qayta oching.
- **Android/iOS:** sertifikatni o'rnating va ishonchli qiling (kerak bo'lsa).

**Diqqat:** ilova HTTP so'rovni HTTPS'ga yo'naltiradi, shuning uchun TV va kiosk
ham `https://...` manzilidan ochilishi kerak. `http://<IP>` faqat tekshirish uchun
(ilova `302` qaytaradi). Cloudflare domeni orqali kirilsa (3.1), haqiqiy sertifikat
bo'ladi va hech narsa o'rnatish shart emas.

### 3.1. Domen va Cloudflare Tunnel (Telegram bot, Mini App, onlayn to'lov uchun)

Bemor boti **polling** bilan ishlaydi (`patientBot.launch()`): u o'zi Telegram'dan xabar
oladi, shuning uchun bot buyruqlari (`/start`, `/narxlar`, ...) ochiq manzilsiz ham ishlaydi.
Ochiq HTTPS manzil **Mini App** (Telegram ichida `tma.html` ochish) va **Payme/Click
callback'lari** uchun kerak. **Telegram webhook'ni o'rnatmang**: u polling'ni uzib qo'yadi
(`409: terminated by setWebhook request`) va bot buyruqlari javob bermay qoladi.

1. Domenni Cloudflare'ga o'tkazing (registratorda nameserver'larni Cloudflare bergan 2 taga
   almashtiring). Zona "Active" bo'lguncha 1–24 soat ketishi mumkin.
2. Domenning eski `A` yozuvini (eski VPS) o'chiring.
3. Tunnel yarating va `/etc/cloudflared/config.yml` da **HTTPS portiga** yo'naltiring:

```yaml
tunnel: <TUNNEL-ID>
credentials-file: /etc/cloudflared/<TUNNEL-ID>.json

ingress:
  - hostname: <domen>
    service: https://127.0.0.1:443
    originRequest:
      noTLSVerify: true
      originServerName: <domen>
  - service: http_status:404
```

   `.env` da `LOCAL_HOST=<domen>` bo'lishi shart (Caddy shu nomga sertifikat beradi).
   `http://127.0.0.1:80` ishlatmang: cheksiz yo'naltirish sikli bo'ladi.
4. Cloudflare DNS'da `CNAME @` → `<TUNNEL-ID>.cfargotunnel.com` (Proxied).
5. Bot tokenini `.env` ga ekranda ko'rsatmasdan yozing va ilovani qayta yarating:

```bash
read -rsp "Bot token: " T; echo
sed -i "s|^TELEGRAM_TOKEN_PATIENT=.*|TELEGRAM_TOKEN_PATIENT=$T|" .env; unset T
docker compose up -d app
```

   Tekshirish: botga `/narxlar` yozing. `getWebhookInfo` da `"url":""` (bo'sh) bo'lishi kerak.
   Mini App: BotFather → Bot Settings → Menu Button → `https://<domen>/tma.html`.

### 3.2. Mavjud o'rnatishni yangilash (eski stek allaqachon ishlayotgan bo'lsa)

Serverda eski `docker compose` loyihasi bo'lsa (masalan `/opt/falcon-app`), ma'lumot
va STT ko'prigini saqlash uchun **shu loyiha nomi** bilan yangilang:

```bash
# 1. Zaxira
cp /opt/falcon-app/.env ~/env-backup-$(date +%F)
docker exec <loyiha>-db-1 sh -c 'pg_dump -U ${POSTGRES_USER:-falcon} -Fc ${POSTGRES_DB:-falcon_ai_os}' > ~/db-oldin.dump

# 2. Yangi koddan, eski .env bilan (to'lov kalitlari, tokenlar saqlanadi)
cd ~/falcon-ai-os && cp /opt/falcon-app/.env .env
cat >> .env <<EOF
COMPOSE_PROJECT_NAME=<loyiha>
COMPOSE_FILE=docker-compose.yml:docker-compose.local.yml
COMPOSE_PATH_SEPARATOR=:
LOCAL_HOST=<domen>
WHISPER_FALLBACK_URL=
TELEGRAM_PATIENT_WEBHOOK_SECRET=$(openssl rand -hex 16)
EOF

# 3. Tekshirish va almashtirish
docker compose config --quiet && echo KONFIG-OK
mkdir -p backups/copy
docker compose up -d --build
docker compose run --rm db-bootstrap node scripts/local-seed-clinic.js --name "Oqtosh Klinikasi"
```

Baza hajmi va Docker tarmog'i o'zgarmaydi. Orqaga qaytish: eski papkada `docker compose up -d`.

## 4. Eski bazani tiklash (dump bor bo'lsa)

```bash
docker compose down
docker compose up -d db
# dump faylni ./backups/ ga qo'ying
docker compose exec -T db pg_restore --no-owner --no-privileges \
  -U falcon -d falcon_ai_os < backups/<fayl>.dump
docker compose up -d --build
```

Dump tiklangach 2.7-bosqich (seed-clinic) **kerak emas** — ma'lumot allaqachon bor.
Foydalanuvchi parollari dump'dagi kabi bo'ladi.

## 5. Cheklovlar (lokal rejimda)

- **Telegram Mini App, Payme/Click callback'lari** ochiq HTTPS manzilni talab
  qiladi — faqat LAN'da ishlamaydi (tunnel yoki domen kerak).
- **Telegram bot tokenlarini bo'sh qoldiring**, agar VPS qaytishi mumkin bo'lsa:
  bir token bilan ikki joyda bot ishlasa, ikkalasi ham buziladi.
- Mikrofon/kamera faqat sertifikat ishonchli qilingan kompyuterlarda ishlaydi.
- Internet uzilsa: STT/LLM lokal bo'lgani uchun ishlaydi (`LOCAL_ONLY=true`),
  lekin yangi build qilib bo'lmaydi.

## 6. Kundalik ishlatish

```bash
docker compose ps                  # holat
docker compose logs -f app         # log
docker compose restart app         # qayta ishga tushirish
git pull && docker compose up -d --build   # yangilash
ls backups/                        # zaxiralar
```

Server qayta yonganda konteynerlar o'zi ko'tariladi (`restart: unless-stopped`).

## 7. VPS'ga qaytish

1. Lokal bazadan dump oling: `docker compose exec -T db pg_dump -Fc -U falcon falcon_ai_os > qaytish.dump`
2. VPS'da `db`ni ko'tarib, dump'ni 4-bo'limdagidek tiklang.
3. Domen DNS'ini VPS'ga qaytaring, so'ng lokalni to'xtating (`docker compose down`).
4. Telegram tokenlarini faqat bitta joyda yoqing.

## 8. Muammolar

| Belgi | Sabab / yechim |
|---|---|
| Brauzer "xavfsiz emas" deydi | 3-bo'lim: ildiz sertifikat o'rnatilmagan |
| Mikrofon/kamera ishlamaydi | `https://` ishlatilmayapti yoki sertifikat ishonchsiz |
| `app` ko'tarilmaydi, "PUBLIC_URL" xatosi | `.env`da `PUBLIC_URL=https://...` bo'lishi shart |
| Login sahifasi API'ga ulana olmaydi | frontend eski URL bilan build qilingan — `docker compose up -d --build frontend` |
| 80/443 port band | `.env`da `LOCAL_HTTP_PORT` / `LOCAL_HTTPS_PORT` ni o'zgartiring |
| AI javob bermaydi | `ollama list`, `OLLAMA_HOST=0.0.0.0` va `OLLAMA_URL`ni tekshiring |
| Ovoz matnga aylanmaydi | `WHISPER_URL` manzili/GPU kompyuter yoqilganmi |
| Disk to'ldi | `docker builder prune -af`, `docker image prune -af`, eski zaxiralarni tozalang |
| Zaxira yo'q | `docker compose logs backup`; `BACKUP_COPY_DIR` papkasi mavjudmi |
