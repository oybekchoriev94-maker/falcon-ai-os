# Call-markaz

Bemor klinika raqamiga qo'ng'iroq qiladi → salomlashish → menyu:

| Tugma | Nima bo'ladi |
|---|---|
| 1 | qabulga yozilish: Aziza gaplashadi (o'chiq bo'lsa xodim telefoni jiringlaydi) |
| 2 | narxlar o'qiladi, menyuga qaytadi |
| 3 | manzil va ish vaqti, menyuga qaytadi |
| hech narsa / 0 | xodimga ulanadi |

Xodim 75 soniyada javob bermasa (yoki telefonlar o'chiq bo'lsa), bemorga "o'zimiz
qo'ng'iroq qilamiz" deyiladi va raqami platformada **Qo'ng'iroqlar → Qayta qo'ng'iroq
kerak** ro'yxatiga tushadi. Suhbat ovozi yozilmaydi. Platforma ishlamay qolsa ham
qo'ng'iroqlar ulanaveradi, faqat ro'yxatga yozilmaydi.

## Aziza (1-tugma)

Shifokor, kun, vaqt va ismni so'raydi, bo'sh vaqtni bazadan topadi, qaytarib o'qiydi va
"ha" degandan keyingina yozadi. Narx, manzil va hujjat haqidagi savolga javob beradi.
Yo'nalish, narx va vaqtlar faqat klinika bazasidan olinadi; tibbiy maslahat bermaydi.

Xodimga o'tkazadi: bemor so'rasa (yoki 0 bossa), ketma-ket 3 marta tushunmasa, UZI/tahlil/rentgen
so'ralsa, xavfli belgi aytilsa (avval "103 ga qo'ng'iroq qiling" deydi) yoki Aziza ishlamay qolsa.

Suhbat **ovozi yozilmaydi**, matni 30 kun saqlanadi va **Qo'ng'iroqlar** sahifasida ko'rinadi
(bemorga suhbat boshida aytiladi).

Yoqish (`tinyasr` ishlab turgan bo'lsin; protsessorda ~1 GB xotira, video karta kerak emas):

1. `.env` ga `CC_AZIZA=127.0.0.1:9092`.
2. ```
   docker compose -f docker-compose.yml -f docker-compose.local.yml --profile callcenter --profile aziza build aziza callcenter
   docker compose -f docker-compose.yml -f docker-compose.local.yml --profile callcenter --profile aziza up -d --no-deps aziza callcenter
   ```
O'chirish: `CC_AZIZA=` ni bo'shatib, `callcenter` ni qayta ko'taring.

## Telefon operatoridan so'raladi

- SIP liniya: server manzili, login, parol (login/parol bilan ro'yxatdan o'tadigan turi)
- nechta qo'ng'iroq bir vaqtda o'tadi (kamida 3) va oylik narxi
- server o'chiq bo'lsa qo'ng'iroqni mobil raqamga o'tkazish (**majburiy so'rang**)

## O'rnatish (serverda)

1. `072_phone_calls` va `073_phone_aziza` migratsiyalari va yangi app/frontend odatdagidek qo'yiladi.
2. Platformada **Kiosk ekranlari → yangi qurilma → Telefon stansiyasi**. Chiqqan tokenni
   `.env` dagi `CC_EVENTS_TOKEN` ga yozing.
3. `.env` da `CC_OPERATORS=101:… 102:…` (parollar kamida 12 belgi). SIP liniya bo'lsa
   `CC_SIP_HOST`, `CC_SIP_USER`, `CC_SIP_PASSWORD`; bo'lmasa bo'sh qoldiring.
4. ```
   docker compose -f docker-compose.yml -f docker-compose.local.yml --profile callcenter build callcenter
   docker compose -f docker-compose.yml -f docker-compose.local.yml --profile callcenter up -d --no-deps callcenter
   ```
5. Firewall yoqilgan bo'lsa, faqat klinika tarmog'iga: UDP 5060 va UDP 10000-10100.
   ```
   sudo ufw allow from 192.168.100.0/24 to any port 5060 proto udp
   sudo ufw allow from 192.168.100.0/24 to any port 10000:10100 proto udp
   ```
   **Routerda port ochilmaydi**: liniyaga serverning o'zi ulanadi.

## Xodim telefoni

Kompyuter yoki telefonga bepul SIP dastur (Linphone, MicroSIP, Zoiper):
server — serverning ichki IP manzili, login — `101`, parol — `CC_OPERATORS` dagi, UDP.
Shu kompyuterda platformaning **Qo'ng'iroqlar** sahifasi ochiq tursin.

## Tekshirish

- Xodim telefonidan **500** tering: menyu tashqi qo'ng'iroqdagidek ishlaydi.
- `docker compose … exec callcenter asterisk -rx "pjsip show registrations"` → `Registered`
- `… asterisk -rx "queue show"` → xodim telefoni `Not in use`
- `… logs callcenter` da "Platformaga yozilmadi" bo'lsa — token yoki `LOCAL_HOST` noto'g'ri.

Xodim telefonidan faqat O'zbekiston raqamlariga chiqiladi; xorij ataylab yopiq.

## Ovozlarni o'zgartirish

Narx o'zgarsa `call-center/make-sounds.py` dagi matnni tuzating, yuriting, konteynerni
qayta build qiling. **Ishga tushirishdan oldin narxlarni platformadagi ro'yxat bilan solishtiring.**

Ovoz: Gapiring by Gapi (https://gapi.uz), an adaptation of Kyutai Pocket TTS, CC BY 4.0.
