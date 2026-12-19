# Falcon AI OS — tizim auditi va yo'l xaritasi (Oqtosh klinikasi)

Sana: 2026-12-16. Bu hujjat kodni o'qish va jonli serverni (falconmedai.uz) tekshirish
natijasida tuzildi. "Tasdiqlangan" — kodda yoki jonli tizimda ko'rilgan. "Gumon" —
serverda tekshirish kerak.

## 1. Hozirgi holat (qisqa)

Ishlaydi: kirish/rollar, shifokorlar (13), xizmatlar (606), palatalar (44), registratura,
navbat TV (tuzatildi), kiosk API (token bilan), ovoz (TTS, tuzatildi), Telegram bot
(polling), Mini App, zaxira nusxa sidecar, RLS (tenant izolyatsiyasi).

Kuchli tomonlar (saqlab qolamiz):
- Dorilar partiya bo'yicha FEFO tartibida sarflanadi (`inventory.js`).
- AI dori/dozani deterministik qayta tekshiradi, o'zi tasdiqlamaydi (`medication-check.js`).
- Skribe natijasi shifokor tasdiqlamaguncha kartaga tushmaydi (`scribe.js /confirm`).
- Xodim davomati: geofence + Face ID + zonalar (`attendance.js`, `worker-control.js`, `edge.js`).

## 2. Tasdiqlangan xatolar va bo'shliqlar

| # | Topilma | Xavf | Holat |
|---|---|---|---|
| 1 | Boshqaruv paneli soxta (demo) raqamlar ko'rsatardi | chalg'itadi | tuzatildi, PR kutmoqda |
| 2 | To'lov sahifasi mavjud bo'lmagan API'larni chaqirardi | sahifa ishlamasdi | tuzatildi, PR kutmoqda |
| 3 | Navbat TV (`/queue-tv.html`) Caddy'da yo'naltirilmagan edi | TV ochilmasdi | tuzatildi, #18 |
| 4 | TTS ilovaga ulanmagan edi (`TTS_URL` bo'sh) | TV ovozi yo'q | tuzatildi (server `.env`) |
| 5 | LLM mijozi ikki nusxada: `ai/core/tools.js` va `ai/engines/llm.js` | xatti-harakat farqlanadi | ochiq |
| 6 | `LOCAL_ONLY=true` bo'lsa ham lokal LLM yiqilsa jimgina Groq (bulut)ga o'tadi (`tools.js`: "cloud ga o'tilmoqda") | bemor matni tashqariga chiqishi mumkin | ochiq |
| 7 | `OLLAMA_URL` bo'sh bo'lsa standart `localhost:11434` — konteyner ichida bu konteynerning o'zi | lokal model ishlamaydi, bulutga o'tadi | gumon, serverda tekshirish |
| 8 | Instagram integratsiyasi yo'q (faqat CSP ro'yxatida nomi bor) | murojaatlar yo'qoladi | ochiq |
| 9 | Ombor sarfi bemor/qabul/bo'lim/shifokorga bog'lanmagan; xarajat taqsimoti hisoboti yo'q | "xarajat qayerga ketdi" savoliga javob yo'q | ochiq |
| 10 | Sarflashda muddati o'tgan partiya ham FEFO tartibida olinadi (tekshiruv yo'q) | muddati o'tgan dori ishlatilishi | ochiq |
| 11 | `consume`: qoldiq tekshiruvi tranzaksiyadan oldin, partiya UPDATE natijasi tekshirilmaydi | parallel so'rovda qoldiq noto'g'ri | ochiq |
| 12 | `/signup` ("Bepul boshlash") ochiq; `SEED_*` parollari eski VPS'dan | topshirish xavfi | ochiq |
| 13 | Shifokorlarda shaxsiy login yo'q (0 ta) | ijro nazorati yo'q | ochiq |
| 14 | Zaxira nusxa bitta diskda | disk o'chsa hammasi yo'qoladi | ochiq |
| 15 | `voice-intake` sahifasi statik maket; kioskda `DOCTOR_MATCHES` Oqtosh uchun qattiq yozilgan | funksiya yo'q / klinikaga bog'langan | `voice-intake` haqiqiy qabul oynasiga yo'naltirildi; kiosk `DOCTOR_MATCHES` ochiq |

## 3. Og'riqli nuqtalar bo'yicha reja

### 3.1 Kasallik tarixini to'ldirish (eng katta vaqt yo'qotish)
Bor: diktant → STT (rubaiSTT v2) → LLM → shikoyat/anamnez/ob'ektiv/tashxis/dori/tavsiya,
shifokor tasdiqlaydi.
Kuchaytirish:
1. Mutaxassislik shablonlari: akusher-ginekolog, urolog, reproduktolog, xirurg (13 shifokor shu yo'nalishda).
2. Oldingi tashrif ma'lumotini avtomatik tortish (surunkali kasalliklar, allergiya, dorilar).
3. O'lchov: 30–50 haqiqiy diktant bilan STT va maydon aniqligini o'lchash (WER, to'ldirilmagan maydonlar).
4. 003/u shakliga bir bosishda chiqarish (`form003Generator.js` bor).
5. Lokal model sifatini oshirish (4-bo'lim).

### 3.2 Murojaatlarni qabul qilish (Telegram, Instagram, kiosk)
Bor: Telegram bot + Mini App, kiosk (navbat, band qilish), chatbot agenti.
Yetishmaydi: Instagram. Yo'l: Meta Graph API (Instagram Business) webhook → bir xil
"murojaat" navbati → AI javob + band qilish. Telegram va kiosk bilan bitta jadval.
Talab: klinikaning Instagram Business akkaunti va Meta ilovasi (klinika egasi tasdiqlaydi).

### 3.3 Ombor, sarf xarajatlari, dorilar nazorati
1. Har sarfga `appointment_id`, `patient_id`, bo'lim, shifokor, narx (sarf paytidagi) yozish.
2. Xizmat bajarilganda me'yor (`norms`) bo'yicha avtomatik chiqim.
3. Muddati o'tgan partiyani bloklash, 30/60 kun ogohlantirish.
4. Hisobotlar: bo'lim/shifokor/xizmat bo'yicha xarajat, yo'qotish, norma oshishi.
5. Kamera dalili (`camera-evidence`) bor — uni anomaliyaga ulash.

### 3.4 Xodimlar nazorati
Bor: davomat (Face ID + GPS), zona qoidalari, smenalar, vazifalar, takroriy vazifa shablonlari.
Qo'shish: har kuni kechqurun direktorga Telegram hisobot (kechikish, bajarilmagan vazifa,
zonadan chiqish), xodim reytingi.

### 3.5 Statsionar
`inpatient.js` (1788 qator) katta. Alohida audit kerak: hamshira aylanmasi, dori berish
jurnali, parhez, koyka tarixi. Bu hujjatda hali chuqur tekshirilmagan.

## 4. Lokal AI modellar (klinika serveri)

Hozir: Ollama `qwen2.5:7b`, STT rubaiSTT v2 medium, TTS OmniVoice (GPU `cuda:0` ko'rinadi).
Qoida: bemor matni klinika tashqarisiga chiqmasligi kerak → `LOCAL_ONLY` rejimida bulutga
o'tishni butunlay o'chirish.
Model tanlash GPU xotirasiga bog'liq (serverda `nvidia-smi` va `ollama list` kerak):
- 8–12 GB VRAM: 7–9B model (hozirgi daraja), o'zbekcha tibbiy matnda cheklangan.
- 16–24 GB VRAM: 14–32B model (o'zbek/rus aralash diktant uchun sezilarli yaxshi).
- Vazifaga qarab bo'lish: tez va kichik model (taxminiy tasnif, chatbot), katta model (karta to'ldirish).
Har model almashtirishdan oldin 3.1-bandagi baholash to'plamida solishtiriladi.

## 5. Tavsiya etilgan tartib

1. (P0) Maxfiylik: bulutga jimgina o'tishni o'chirish, `OLLAMA_URL`ni tekshirish, LLM mijozini bittaga birlashtirish.
2. (P0) Topshirish: `SEED_*` almashtirish, `/signup` yopish, shifokor loginlari, tashqi disk.
3. (P1) Tarix to'ldirish: mutaxassislik shablonlari + baholash to'plami + lokal model tanlash.
4. (P1) Ombor: sarfni bemor/bo'limga bog'lash, muddat bloki, xarajat hisobotlari.
5. (P2) Instagram → yagona murojaat navbati.
6. (P2) Xodim kunlik hisoboti, statsionar auditi.
