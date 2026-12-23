# Ovozli istoriya (003-forma): qurish rejasi

Asos: klinika bergan 18 sahifa (003-shakl, 2025-yil 26-dekabr, № 399). Bo'limlarning to'liq tavsifi [tibbiy-karta.md](tibbiy-karta.md) da.

## Maqsad

Shifokor istoriyani qo'lda yozmaydi: gapiradi, ekranda tekshiradi, tasdiqlaydi. Chop etilgan karta 003-shaklga mos chiqadi.

**Tayyor deb hisoblanadi, agar:**

1. Bitta bemorning yotqizishdan chiqarishgacha bo'lgan barcha 003 bo'limlari bitta sahifadan to'ldirilsa.
2. Har bir matnli bo'limda mikrofon ishlasa.
3. Tasdiqlanmagan AI matni kartaga ham, chop etishga ham tushmasa.
4. Chiqarishdan oldin tizim qaysi bo'lim bo'sh ekanini ko'rsatsa.

## O'zgarmas qoidalar

- **Qoralama → shifokor tekshiradi → tasdiqlaydi.** Kim va qachon tasdiqlagani saqlanadi.
- **Aytilmagan narsa yozilmaydi.** Diktantda izi yo'q tashxis, dori yoki raqam bo'shatiladi.
- **"So'ralmagan" va "yo'q" boshqa-boshqa.** Aytilmagan savolga "yo'q" deb yozilmaydi.
- **Diktant yo'qolmaydi.** Audio avval diskka yoziladi, asl matn tuzatishdan keyin ham saqlanadi.
- **Rozilik va shartnoma tekshiruvi chetlab o'tilmaydi.**

## Qog'oz va tizim solishtiruvi

| 003 bo'limi | Kim to'ldiradi | Saqlanadigan joy | Ovoz |
|---|---|---|---|
| Muqova | Qabulxona, shifokor | `patients`, `admissions` | Bor |
| Qabul bo'limidagi birlamchi ko'rik (3-bet) | Qabul shifokori | `patient_intake_examinations` | **Yo'q**, 3-bosqich |
| SanPIN epid-anamnez (6 savol) | Qabul shifokori | `patient_epi_anamnesis` | **Yo'q**, 3-bosqich |
| Davolovchi vrach ko'rigi (ginekologiya) | Davolovchi shifokor | `clinical_diagnoses` | **Yo'q**, 3-bosqich |
| Bo'lim shifokori ko'rigi (5-bet) | Bo'lim mudiri | `admissions.treatment_plan` | **Yo'q**, 3-bosqich |
| Kundalik va vrach ko'rigi (6-bet) | Davolovchi shifokor | `daily_notes` | Bor, shablon maydonlari yo'q |
| Operatsiya va tug'ruq bayonnomasi | Jarroh, akusher | `operation_protocols` | **Yo'q**, 3-bosqich |
| Tekshiruv rejasi (10 tur, 4-bet) | Shifokor | `lab_orders` | **Yo'q**, 4-bosqich |
| Dori varag'i | Shifokor, hamshira | `prescriptions`, `prescription_executions` | **Yo'q**, 4-bosqich |
| Harorat varaqasi | Hamshira | `daily_notes`, hamshira kuzatuvi | Shart emas, grafik |
| Yakuniy xulosa (7-bet) | Uch imzo | `discharges` | AI loyihasi bor |
| Rozilik, shartnoma, dalolatnoma | Qabulxona, kassa | `patient_consents`, `service_contracts`, `service_acts` | Kerak emas (imzo) |

Operatsiya va tug'ruq bayonnomasi hamda tug'ruqdan keyingi istoriya qog'ozi 18 sahifa ichida **yo'q**. Bayonnoma jadvali tizimda bor, lekin klinikaning o'z qog'oziga solishtirilmagan.

## Bosqichlar

### 1-bosqich. Topilgan kamchiliklar — kod tayyor

| Kamchilik | Tuzatish |
|---|---|
| Ovoz yozuvi saqlanmasdi (`recording_saved: false`) | Docker imijida papka yaratilmagan edi, `root` egaligida qolardi. Serverda tasdiqlash kerak |
| Shikoyat "izoh"ga tushardi | Izohdan yoki diktantning o'zidan shikoyat maydoniga ko'chadi |
| "tugruq", "ogriq" kabi yozuvlar | Tibbiy so'zlar ro'yxati bo'yicha apostrof tiklanadi |
| Yo'nalishsiz ko'rikda shikoyat, bosim, puls, tavsiya yo'qolardi | "Umumiy ko'rik" shabloni |
| Aytilgan bemor ismi tushib qolardi | "Bemor ..." dan keyingi ism-familiya qoida bilan olinadi |
| "Tuzni kamaytirish" dori bo'lib yozilardi | Tavsiyalarga ko'chadi |
| Obhod tuzatilganda ikkinchi yozuv paydo bo'lardi, xato birinchisi qolardi | Tuzatish o'sha yozuvni yangilaydi |
| Har qanday ovozli obhod "ertalab" deb yozilardi | Smena klinika vaqti bilan |
| Bayonnoma va klinik tashxis shablonida AI javobi tekshirilmasdi | Diktantga solishtiriladi, 0 va bo'sh qiymat tushmaydi |
| Ovozli hisobotni har qanday xodim yarata olardi | Faqat shifokor, admin, rahbar |

### 2-bosqich. Bitta "Istoriya" sahifasi — kod tayyor (kundalik bo'limi)

- `/wards/istoriya/[yotqizish]`: chapda 003 bo'limlari qog'ozdagi tartibda, har birida holat (bo'sh, qoralama, tasdiqlangan).
- O'ngda tanlangan bo'lim: maydonlar, bitta mikrofon, asl matn, "Tasdiqlash".
- Migratsiya 064, `history_drafts`: yotqizish, bo'lim, maydonlar, asl matn, audio, holat, kim va qachon tasdiqlagan. Tasdiqlangandagina yuqoridagi jadvallarga yoziladi.
- Bitta umumiy yo'l: `POST /api/inpatient/admissions/:id/history/:section/voice`. Har bo'limga alohida endpoint yozilmaydi.
- Bo'lim maydonlari bitta faylda (`ai/protocols/form003-sections.js`). Undan prompt, ekran, tekshiruv va chop etish foydalanadi.
- Birinchi ulanadigan bo'lim — kundalik, qog'ozdagi tayyor variantlar bilan: umumiy ahvol, teri, qorin, jigar-taloq, Pasternatskiy, ich kelishi, peshob, jarohat.
- **Qabul:** obhod aytiladi, shablon belgilanadi, tasdiqlanmaguncha 003 PDF da ko'rinmaydi.

### 3-bosqich. Ovozsiz bo'limlar — kod tayyor (operatsiya bayonnomasidan tashqari)

Bu bo'limlarda model ishlatilmaydi: shifokor sarlavhani aytadi, gap so'zma-so'z shu maydonga tushadi
(`ai/protocols/form003-fields.js`). Operatsiya va tug'ruq bayonnomasi qog'oz namunasi kelgach qo'shiladi.

Tartib: birlamchi ko'rik → epid-anamnez → davolovchi vrach ko'rigi (Status genitalis, ko'zgu, PV) → bo'lim shifokori ko'rigi → operatsiya va tug'ruq bayonnomasi.

- Epid-anamnezda hozir aytilmagan savol "yo'q" bo'lib saqlanadi. Bu tuzatiladi: "so'ralmagan" alohida holat, 6 savolning hammasi javobsiz tasdiqlanmaydi.
- **Qabul:** har bo'lim uchun kamida 5 ta o'ylab topilgan diktant sinovi, o'zbekcha va ruscha.

### 4-bosqich. Tayinlovlar

- Diktantdagi dori va tahlillar **taklif** bo'lib chiqadi, shifokor bittalab tasdiqlaydi.
- Allergiya va dorilar to'qnashuvi tasdiqlashdan oldin ko'rsatiladi.
- Harorat varaqasi grafigi: harorat, bosim, puls, ertalab va kechqurun.
- **Qabul:** tasdiqlanmagan dori hamshira ro'yxatida ko'rinmaydi.

### 5-bosqich. Yakunlash va chop etish

- Epikriz faqat tasdiqlangan yozuvlardan tuziladi.
- Chiqarishdan oldin to'liqlik ro'yxati: bo'sh bo'limlar va yetishmayotgan imzolar.
- PDF qog'ozdagi tartibga keltiriladi. Hozirgi shrift (Helvetica) kirill harflarini chiqarmaydi, ruscha diktant buzilib chop etiladi: kirillni qo'llaydigan shrift qo'shiladi.
- **Qabul:** chop etilgan namuna qog'oz bilan bo'limma-bo'lim solishtiriladi.

### 6-bosqich. Klinikada sinov

- 2–3 shifokor, roziligi olingan bemorlar, qog'oz istoriya parallel yuritiladi.
- O'lchanadi: maydonlar aniqligi, shifokor tuzatgan maydonlar ulushi, bitta istoriyaga ketgan vaqt.
- Topilgan xato so'zlar lug'atga qo'shiladi.

## Klinikadan kerak

1. Tug'ruqdan keyingi istoriya qog'ozi (003 dan farq qilsa) — 3-bosqichdan oldin.
2. Operatsiya va tug'ruq bayonnomasining qog'oz namunasi — 3-bosqichdan oldin.
3. TEST bemor uchun rozilik va shartnoma — obhod va epikrizni jonli sinash uchun.
