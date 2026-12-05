# Oqtosh Klinikasi ("Gulnigor Shifomed" XK) — Falcon AI OS'ni topshirish ketma-ketligi

Batafsil o'qitish darslari: [oqtosh_topshirish_va_oqitish_reja.md](../oqtosh_topshirish_va_oqitish_reja.md).
Bu hujjat — topshirishning **qat'iy tartibdagi** bosqichlari: har bir bosqich oldingisi yopilmaguncha boshlanmaydi.

---

## 0-bosqich. Kodni muzlatish va productionga chiqarish (T-7 … T-5 kun)

1. Ish nusxasidagi barcha o'zgarishlarni ko'rib chiqish (hozir ~100 ta commit qilinmagan fayl: `uzi.js`, `surgeries.js`, `itn-normalizer.js`, yangi dashboard sahifalari va h.k.).
2. Keraklilarini mavzular bo'yicha commit qilish, keraksizlarini (`scratch/`, `creata_output/`, `.codex_build/`, `*.log`, `t_*.json`, `token.txt`) chiqarib tashlash.
3. `npm test` — barcha testlar yashil bo'lishi shart.
4. `main` ga merge → CI → `scripts/deploy.sh` ([production-deployment.md](production-deployment.md)).
5. Shu kundan topshirishgacha faqat xato tuzatishlar kiritiladi, yangi funksiya yo'q.

**Yopilish sharti:** production `falconmedai.uz` aynan topshiriladigan commit SHA'da ishlayapti.

## 1-bosqich. Server va xavfsizlik (T-5 kun)

1. `.env` dagi barcha secretlar haqiqiy va noyob (`JWT_SECRET`, `POSTGRES_PASSWORD`, `ADMIN_PASSWORD`, `SEED_*_PASSWORD`).
2. Repo ildizidagi `cert.pem`, `key.pem`, `token.txt`, `t_*.json` productionga tushmaganini tekshirish.
3. Zaxira nusxa: `scripts/backup-pg.sh` cron'da ishlayapti; **bitta tiklashni sinab ko'rish** (`scripts/restore-pg.sh` test bazaga).
4. `scripts/watchdog.sh` / healthcheck ishlayapti, HTTPS sertifikati amal qiladi.

**Yopilish sharti:** zaxiradan tiklash muvaffaqiyatli sinab ko'rilgan.

## 2-bosqich. Klinika ma'lumotlari (T-4 kun)

1. `oqtosh` tenanti mavjud va faol (rekvizitlar: "Gulnigor Shifomed" XK).
2. Migratsiya 054 natijasini tekshirish: **601 xizmat, 44 palata, 113 koyka, 35 jarrohlik amaliyoti**.
3. Narxlarni klinika bilan solishtirish: mahalliy/xorijiy narx (`foreign_price`), shifokor ulushi (`doctor_share`), koyka kunlik narxi (230 000 so'm).
4. Shifokorlar ro'yxati, xonalari, ish jadvali — klinika tasdiqlaydi.
5. Migratsiya 057 ishlaganini tekshirish va **Sozlamalar → Klinika profili** sahifasida
   nom, yuridik nom, manzil, telefon, call-center, ish tartibi va to'lov QR rasmini
   tasdiqlash — Telegram bot va navbat TV endi shu ma'lumotlarni ko'rsatadi.

**Yopilish sharti:** bosh shifokor/hisobchi narxnoma va shifokorlar ro'yxatini yozma tasdiqlagan.

## 3-bosqich. Foydalanuvchilar va rollar (T-3 kun)

1. Xodimlarni kiritish: `scripts/seed_oqtosh_staff.js`, shifokor loginlari — `scripts/bulk-doctor-logins.js`.
2. Rollar: `ceo` (direktor), `admin`, `doctor`, `receptionist`, `cashier`, `nurse` — har bir xodimga faqat o'z roli.
3. Har bir rol bilan bir marta kirib, menyu va ruxsatlar to'g'riligini tekshirish.
4. Vaqtinchalik parollar konvertlarga; birinchi kirishda almashtirish talab qilinadi.

**Yopilish sharti:** har bir rol bilan test-kirish muvaffaqiyatli.

## 4-bosqich. Klinikadagi uskunalar (T-2 kun, joyida)

1. Navbat TV: `https://falconmedai.uz/queue-tv.html?token=<TV_TOKEN>` to'liq ekranda, ovoz eshitiladi.
   Token endi kodda yo'q — admin paneldan TV qurilmasi uchun **yangi** token yarating
   (eski `kd_oqtosh_tv_queue_2026_live` ochiq HTML'da turgan, uni bekor qiling).
2. Registratura, kassa, shifokor kompyuterlari: brauzer, tizimga kirish, printer.
3. To'lov: UzQr stendi (Click/Payme/Uzum) — bitta haqiqiy kichik summa bilan sinov.
4. Telegram bot va TMA: `tma.html?clinic=oqtosh` ochiladi, navbat olinadi.
5. Davomat agenti (agar yoqilsa): `agent/attendance` va yuz tanish kamerasi.
6. Wi-Fi barcha xonalarda barqaror; mikrofonlar (AI Scribe uchun) ishlaydi.

**Yopilish sharti:** har bir ish joyi chek-listdan o'tgan.

## 5-bosqich. "Bemor zanjiri" — to'liq sinov (T-1 kun)

Bitta test bemor bilan boshidan oxirigacha:

1. Bot orqali navbat → registratura ko'radi;
2. Jonli kelgan bemor ro'yxatga olinadi;
3. Kassa to'lov oladi (naqd + UzQr);
4. Shifokor TV orqali chaqiradi, AI Scribe/UZI shablon bilan xulosa yozadi;
5. Laboratoriya natijani kiritadi → bemor Telegramiga keladi;
6. Statsionarga yotqizish → koyka band, muolaja belgilanadi, chiqarish;
7. Rahbar dashboardida tushum va KPI ko'rinadi.

Keyin barcha test yozuvlarni o'chirish.

**Yopilish sharti:** zanjir xatosiz o'tdi, test ma'lumotlar tozalandi.

## 6-bosqich. Topshirish kuni

| Vaqt | Ish |
|---|---|
| 09:00–09:30 | Yakuniy texnik tekshiruv (4-bosqich chek-listi qisqacha) |
| 09:30–10:00 | Rahbariyatga demo: dashboard, tushum, KPI |
| 10:00–13:00 | Rollar bo'yicha o'qitish (registratura/kassa → shifokorlar → laboratoriya → hamshiralar → rahbariyat) |
| 14:00–14:30 | Xodimlar ishtirokida jonli "bemor zanjiri" |
| 15:00 | Qabul-topshirish aktini imzolash, parol konvertlari, qo'llab-quvvatlash Telegram guruhi |

Topshiriladigan hujjatlar: akt (2 nusxa), parollar konverti, har xona uchun 1 varaqli eslatma, kim bilan qanday bog'lanish ro'yxati.

## 7-bosqich. Birinchi 2 hafta (gipercare)

1. 1–3 kun: jamoadan bir kishi klinikada joyida turadi.
2. Har kuni kechqurun: xatolar logi, zaxira nusxa, foydalanuvchi savollari.
3. 1-haftada: rahbariyat bilan qisqa uchrashuv — nima ishlayapti, nima tuzatiladi.
4. 14-kun: yakuniy uchrashuv, qo'llab-quvvatlash shartnomasi (SLA) rejimiga o'tish.

---

## Qisqa chek-list

- [ ] 0. Kod commit qilingan, testlar yashil, productionga deploy
- [ ] 1. Secretlar, zaxira va tiklash sinovi
- [ ] 2. Xizmatlar, narxlar, palatalar klinika tomonidan tasdiqlangan
- [ ] 3. Xodimlar va rollar, test-kirish
- [ ] 4. TV, kompyuter, printer, UzQr, bot, Wi-Fi
- [ ] 5. To'liq bemor zanjiri sinovi + test ma'lumot tozalandi
- [ ] 6. O'qitish va akt imzolandi
- [ ] 7. 2 haftalik kuzatuv

---

## Server tomonida bajariladigan buyruqlar (runbook)

Quyidagilar productionga kirish talab qiladi — VPS'da `/opt/falcon-ai-os` ichida bajariladi.

### A. Migratsiyalar (054, 057, 058) va tekshiruv

```bash
docker compose run --rm app node scripts/migrate.js
docker compose exec db psql -U falcon falcon_ai_os -c "
  SELECT
    (SELECT COUNT(*) FROM services_catalog s JOIN tenants t ON t.id=s.tenant_id WHERE t.code='oqtosh' AND s.active) AS xizmatlar,
    (SELECT COUNT(*) FROM wards w JOIN tenants t ON t.id=w.tenant_id WHERE t.code='oqtosh') AS palatalar,
    (SELECT COUNT(*) FROM beds b JOIN tenants t ON t.id=b.tenant_id WHERE t.code='oqtosh') AS koykalar;
  SELECT key, value FROM clinic_settings cs JOIN tenants t ON t.id=cs.tenant_id
   WHERE t.code='oqtosh' AND key IN ('legal_name','call_center','working_hours','payment_qr_url');"
```

Kutilgan natija: 601 xizmat, 44 palata, 113 koyka va 4 ta sozlama qatori.
`payment_qr_url` dagi fayl (`public/uploads/payment-qr/oqtosh-uzqr-flyer.jpg`) serverda borligini tekshiring.

### B. Navbat TV tokenini almashtirish

Eski token (`kd_oqtosh_tv_queue_2026_live`) ochiq HTML'da turgani uchun uni oshkor bo'lgan deb hisoblang.

1. Admin sifatida kiring → **Kiosk qurilmalari** (`/kiosk-devices`) → yangi qurilma "Navbat TV" (token faqat bir marta ko'rsatiladi).
2. Eski TV qurilmasini shu sahifada **o'chiring** (toggle).
3. TV brauzerida oching: `https://falconmedai.uz/queue-tv.html?token=<YANGI_TOKEN>` — token TV xotirasida saqlanadi.

### C. Shifokor loginlari

```bash
# Avval nima bo'lishini ko'rish (hech narsa o'zgarmaydi)
docker compose run --rm app node scripts/bulk-doctor-logins.js --clinic "Oqtosh Klinikasi" --dry-run
# Haqiqiy yaratish — parollar faqat ekranga chiqadi, darhol chop eting
docker compose run --rm app node scripts/bulk-doctor-logins.js --clinic "Oqtosh Klinikasi"
```

Parollar ro'yxatini muhrlangan konvertda bosh shifokorga topshiring. Har bir shifokor `/doctor` va AI Scribe'ga bir marta kirib ko'rsin.

### D. "Bemor zanjiri" (5-bosqich)

Lokal muhitda ishlaydigan PostgreSQL yo'q, shuning uchun to'liq sinov faqat productionda
(yoki staging'da) test bemor bilan o'tkaziladi va keyin test yozuvlari o'chiriladi.

### E. Davomat kamerasi (Garoo) tokeni

`scripts/oqtosh_garoo_face_agent.py` da token avval kodga yozilgan edi — endi
`FALCON_DEVICE_TOKEN` muhit o'zgaruvchisidan olinadi. Eski token (`oqtosh_garoo_...`)
ishlatilgan bo'lsa, `/kiosk-devices` da yangi davomat qurilmasi yarating, eskisini
o'chiring va klinika kompyuterida o'rnating:

```powershell
setx FALCON_DEVICE_TOKEN "<YANGI_TOKEN>"
```
