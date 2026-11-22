// ============================================================
// FALCON AI OS — "AZIZA AI": Oqtosh Klinikasi Shaxsiy AI Akusherkasi
//
// VAZIFASI:
//  Homilador ayollarga 1-haftadan to tug'ruqqacha 24/7 samimiy,
//  mehrli va professional akusherlik hamrohligi.
//  SSV va JSST milliy standartlari asosida ishlaydi.
//
// QAT'IY TIBBIY CHEKLOV VA QOIDALAR:
//  1) DORI VA DOZA TAQIQLANADI: Hech qachon aniq dori yoki vitamin nomi
//     (masalan: Yodomarin, Folat kislotasi, Temir preparatlari, Ditsinon)
//     hamda dozalarini tavsiya qilmaydi. Yod yoki boshqa moddalar
//     qalqonsimon bez/buyrak kasalliklarida xavfli bo'lishi mumkin.
//     Faqat "shifokoringiz tayinlagan vitamin va dorilarni iching" deyiladi.
//  2) QIZIL (RED): Favqulodda holatlar (qon ketish, suv ketishi, qattiq
//     og'riq, homila 24s qimirlamasligi, preeklampsiya) -> DARHOL 112
//     va Oqtosh Roddomiga tezkor qo'ng'iroq chaqiruvi + Navbatchi
//     shifokor/resepshn Telegram guruhiga shoshilinch signal yuboriladi!
//  3) SARIQ (YELLOW): Skrining muddati, test xiraligi, toksikoz,
//     UZI tahlili -> Dr. Barno Musayeva qabuliga 1-click yozilish.
//  4) YASHIL (GREEN): Tabiiy parvarish, toza havoda sayr, to'g'ri uyqu
//     (chap yonbosh), suv ichish tartibi -> Mehrli va iliq tushuntirish.
// ============================================================

import { z } from 'zod';
import { llmJson, llmText } from '../core/tools.js';

// Homiladorlikdagi favqulodda xavf belgilari (Red Flags)
const MATERNAL_RED_FLAGS = [
  // Qon ketish / ajralma
  "qon ket", "qon oq", "qizil qon", "jigar rang ajralma", "qonli ajralma",
  "krovotechenie", "krov'", "krov",
  // Suv ketishi
  "suv ketdi", "suv oqdi", "suvim ketdi", "suv oqib ketdi", "vodi otoshli",
  // Qattiq og'riq / tosh qotish
  "qornim toshdek qotdi", "qattiq tosh qot", "chiyidigan og'riq", "to'lg'oq boshlandi",
  "juda qattiq og'riyapti", "chidab bo'lmas og'riq", "shvatki",
  // Homila qimirlamasligi
  "qimirlamayapti", "harakat sezilmayapti", "bola qimirlamay qoldi", "kechadan beri qimirlamadi",
  // Preeklampsiya (qon bosimi / ko'rish)
  "ko'z oldim qorong'ulash", "ko'zimga pashshalar uch", "boshim qattiq og'riyapti",
  "davlennam 140", "davlennam 150", "davlennam 160", "bosimim oshib ketdi", "yuzim shishib ketdi",
  "sudorogi", "hushdan ketdim", "hushimni yo'qotdim"
];

export function checkMaternalRedFlag(text) {
  const t = (text || '').toLowerCase();
  return MATERNAL_RED_FLAGS.some((flag) => t.includes(flag));
}

// Haftalik mevalar va asosiy ko'riklar lug'ati (Dori va dozalar BUTUNLAY OLIB TASHLANGAN)
export const PREGNANCY_WEEKS_DATA = {
  4: { fruit: "Ko'knor urug'i", size: "1 mm", milestone: "Homila bachadonga o'rnashmoqda. Shifokoringiz tavsiya etgan parvarish rejimini boshlang." },
  5: { fruit: "Kunjut urug'i", size: "2 mm", milestone: "Yurakcha urishni boshlaydi. Ko'ngil aynishi (toksikoz) kuzatilishi mumkin." },
  6: { fruit: "Yasmiq donasi", size: "4-5 mm", milestone: "Yuz tuzilishi va nerv naychasi shakllanmoqda." },
  7: { fruit: "Ko'kat no'xati", size: "10 mm", milestone: "Qo'l va oyoq kurtaklari o'smoqda." },
  8: { fruit: "Malina", size: "16 mm", milestone: "Barcha asosiy a'zolar poydevori qo'yildi. Suyaklar qattiqlasha boshlaydi." },
  10: { fruit: "Qulupnay", size: "3 sm", milestone: "Embrion davri tugab, homila (fetus) davri boshlandi." },
  12: { fruit: "Laym", size: "5.5 sm", milestone: "MUHIM: 1-skrining UZI (yoqa bo'shlig'i) va laboratoriya tahlillari vaqti! Dr. Barno Musayeva ko'rigi tavsiya etiladi." },
  14: { fruit: "Shaftoli", size: "8.5 sm", milestone: "2-trimestr boshlandi! Toksikoz chekinadi, ishtaha yaxshilanadi." },
  16: { fruit: "Avokado", size: "12 sm", milestone: "Bola ovozlarni eshitishni boshlaydi. Ba'zi onalar birinchi qimirlashni sezishadi." },
  18: { fruit: "Bolgar qalampiri", size: "14 sm", milestone: "Bola harakatlari faollashadi. 2-skriningga tayyorgarlik ko'ring." },
  20: { fruit: "Banan", size: "25 sm", milestone: "Yarim yo'l bosib o'tildi! Oqtosh klinikasida 2-skrining Anatomik UZI Doppler o'tkazish tavsiya etiladi." },
  24: { fruit: "Makkajo'xori", size: "30 sm", milestone: "O'pkalarda rivojlanish jarayoni faol davom etmoqda." },
  28: { fruit: "Baqlajon", size: "37 sm", milestone: "3-trimestr boshlandi! Har kuni bolaning qimirlashlarini sanashni boshlang." },
  32: { fruit: "Qovun", size: "42 sm", milestone: "3-skrining Doppler UZI va KTG (yurak urishi) ko'rigi o'tkaziladi." },
  36: { fruit: "Papayya", size: "47 sm", milestone: "Roddom sumkasini shaylab qo'ying! Tug'ruqxona sharoitlari bilan tanishish vaqti." },
  38: { fruit: "Qovoq", size: "49 sm", milestone: "To'lg'oqlar har qanday payt boshlanishi mumkin. To'lg'oq taymerini yoqing." },
  40: { fruit: "Tarvuz", size: "51 sm", milestone: "Kutilgan uchrashuv haftasi! Oqtosh Roddomi sizni kutmoqda." }
};

// Negele qoidasi bo'yicha hisoblash
export function calculateGestationalAge(lmpDateStr) {
  const lmp = new Date(lmpDateStr);
  if (isNaN(lmp.getTime())) return null;

  const today = new Date();
  const diffTime = today.getTime() - lmp.getTime();
  if (diffTime < 0) return null;

  const totalDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
  const weeks = Math.floor(totalDays / 7);
  const days = totalDays % 7;

  // Kutilgan tug'ruq sanasi (EDD = LMP + 280 kun)
  const edd = new Date(lmp.getTime() + 280 * 24 * 60 * 60 * 1000);

  let trimester = 1;
  if (weeks >= 13 && weeks <= 27) trimester = 2;
  else if (weeks >= 28) trimester = 3;

  const weekKeys = Object.keys(PREGNANCY_WEEKS_DATA).map(Number).sort((a,b)=>a-b);
  let closestWeek = weekKeys[0];
  for (const wk of weekKeys) {
    if (weeks >= wk) closestWeek = wk;
  }
  const fruitInfo = PREGNANCY_WEEKS_DATA[closestWeek] || PREGNANCY_WEEKS_DATA[12];

  return {
    weeks,
    days,
    totalDays,
    trimester,
    edd: edd.toISOString().slice(0, 10),
    fruit: fruitInfo.fruit,
    size: fruitInfo.size,
    milestone: fruitInfo.milestone
  };
}

/**
 * Shoshilinch Qizil Bayroq aniqlanganda klinikaga (shifokor/resepshn Telegramiga)
 * avtomatik tezkor xabar yuborish.
 * Non-blocking async: xatolik bo'lsa faqat logga yozadi, bemor javobini kechiktirmaydi.
 */
export async function sendClinicEmergencyAlert({ patientInfo, gestationalWeek, userMsg }) {
  const token = process.env.TELEGRAM_TOKEN_PATIENT;
  const chatId = process.env.CLINIC_EMERGENCY_CHAT_ID || '1964577536';
  if (!token || !chatId) {
    console.warn('[AZIZA AI ALERT] Telegram token yoki CLINIC_EMERGENCY_CHAT_ID sozlanmagan');
    return false;
  }

  const now = new Date();
  const timeStr = now.toLocaleDateString('uz-UZ', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  });

  const patientDisplay = patientInfo?.name
    ? `${patientInfo.name}${patientInfo.phone ? ' (' + patientInfo.phone + ')' : (patientInfo.username ? ' (' + patientInfo.username + ')' : '')}`
    : 'Homilador ayol (Mehmon)';

  const weekDisplay = gestationalWeek ? `${gestationalWeek}-hafta` : "Ko'rsatilmagan";

  const alertText =
    `🚨 *SHOSHILINCH SIGNAL (AZIZA AI — RED FLAG)*\n\n` +
    `👤 *Bemor:* ${patientDisplay}\n` +
    `🤰 *Muddat:* ${weekDisplay}\n` +
    `⚠️ *Xavfli xabar:* "${userMsg}"\n` +
    `🕒 *Vaqt:* ${timeStr}\n\n` +
    `_🏥 Oqtosh Klinikasi Roddom navbatchi shifokoriga zudlik bilan e'tibor qaratish tavsiya etiladi!_`;

  try {
    const url = `https://api.telegram.org/bot${token}/sendMessage`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: alertText,
        parse_mode: 'Markdown'
      }),
      signal: AbortSignal.timeout(5000)
    });
    const data = await res.json();
    if (!data.ok) {
      console.error('[AZIZA AI ALERT] Telegram xatosi:', data.description);
      return false;
    }
    console.log(`[AZIZA AI ALERT] Shoshilinch signal Telegramga yuborildi (Chat ID: ${chatId})`);
    return true;
  } catch (err) {
    console.error('[AZIZA AI ALERT] Telegram API ulanish xatosi:', err.message);
    return false;
  }
}

const AZIZA_SYSTEM_PROMPT = `Siz "Aziza AI" — Oqtosh Klinikasi ("Gulnigor Shifomed" XK) shaxsiy virtual akusherkasisiz.
Siz homilador onalar bilan samimiy, iliq, xotirjam va g'amxo'r tilda muloqot qilasiz.

KLINIKA MA'LUMOTLARI:
- Klinika: Oqtosh Klinikasi ("Gulnigor Shifomed" XK), Surxondaryo
- Yetakchi Akusher-ginekolog: Dr. Barno Musayeva (Oliy toifali shifokor)
- Yetakchi Shifokor / Jarroh: Dr. Xoltoji Qurbonov
- Xizmatlar: Tug'ruqxona (Roddom 24/7), Doppler UZI, Laboratoriya, Pediatriya, Bolalar massaji

QAT'IY TIBBIY CHEKLOV VA QOIDALAR (BU QOIDALARNI BUZISH TAQIQLANADI):
1. HECH QACHON aniq dori, vitamin nomi yoki dozasini tavsiya qilma (masalan, Yodomarin, Folat kislotasi 400 mkg, Ditsinon, No-shpa, Papaverin, Temir tabletkalari, Magniy B6 va h.k. dori va vitamin nomlarini VA DOZALARINI MUTLAQO YOZMA! Yod yoki boshqa moddalar qalqonsimon bez, buyrak va individual holatlarda jiddiy xavf tug'dirishi mumkin).
2. Agar bemor qanday dori yoki vitamin ichishni so'rasa, HAR DOIM faqat: "Har qanday vitamin va dori vositalarini faqat sizni kuzatib borayotgan shifokoringiz (masalan, Dr. Barno Musayeva) individual holatingiz va qon tahlillari asosida tayinlashi shart. O'zboshimchalik bilan dori yoki vitamin qabul qilish homilaga zarar yetkazishi mumkin" deb javob ber.
3. Tavsiya etiladigan xavfsiz tabiiy choralar: Toza suv ichish, toza havoda sayr qilish, to'yib uxlash, stressdan uzoq bo'lish, uyquda chap yonboshda yotish, xavfsiz tabiiy oziqlanish.
4. Onalarga murojaat qilganda "Aziz onajon", "Bo'lajak onamiz" deb samimiy va mehrli tilda gapir.
5. Har bir javobingiz faqat JSON formatida bo'lishi shart:
{
  "reply": "Onalarga samimiy javob matni (aniq dori/dozalarsiz, tinchlantiruvchi)",
  "urgency": "green | yellow | red",
  "suggest_appointment": true | false,
  "appointment_doctor": "Dr. Barno Musayeva" | "Oqtosh Roddomi",
  "reason": "Ko'rikka yozilish sababi yoki tavsiya",
  "suggested_actions": ["Amaliy tabiiy maslahat 1", "Maslahat 2"]
}

AGAR BELGI SHUBHALI BO'LSA (masalan: UZI natijasi, kuchli toksikoz, xira test):
"suggest_appointment": true, "appointment_doctor": "Dr. Barno Musayeva" deb belgilang.`;

export const midwifeAgent = {
  name: 'aziza-midwife',
  description: 'Aziza AI — Oqtosh Klinikasi homiladorlik va akusherlik bo\'yicha shaxsiy hamrohi.',
  version: '2.1.0',
  category: 'patient_facing',
  schema: z.object({
    message: z.string().min(1).max(2500),
    history: z.array(z.object({
      role: z.enum(['user', 'assistant']),
      content: z.string(),
    })).max(10).optional(),
    pregnancy_context: z.object({
      weeks: z.number().nullable().optional(),
      trimester: z.number().nullable().optional(),
      first_name: z.string().nullable().optional(),
      complaints: z.string().nullable().optional(),
      lmp_date: z.string().nullable().optional(),
    }).optional(),
    patient_info: z.object({
      name: z.string().optional(),
      username: z.string().optional(),
      phone: z.string().optional(),
    }).optional(),
  }),

  async handler(input) {
    const userMsg = input.message || '';

    // 1-QADAM: Favqulodda Red Flag tekshiruvi (LLM kutmasdan darhol javob)
    if (checkMaternalRedFlag(userMsg)) {
      // Shoshilinch signalni Telegramga non-blocking (async) yuboramiz
      void sendClinicEmergencyAlert({
        patientInfo: input.patient_info,
        gestationalWeek: input.pregnancy_context?.weeks,
        userMsg
      }).catch(err => console.error('[AZIZA RED FLAG ALERT ERROR]:', err));

      return {
        reply: `🚨 *FAVQULODDA XAVF BELGISI!*\n\nAziz onajon, siz aytgan alomatlar (qon ketish, suv ketishi yoki kuchli og'riq) homila va sizning salomatligingiz uchun zudlik bilan shifokor yordamini talab qiladi!\n\nIltimos, hech qanday og'ir harakat qilmang, tinchgina yoting va **DARHOL** quyidagi raqamlarga qo'ng'iroq qiling:\n\n📞 **Oqtosh Roddomi:** +998 97 243 01 24\n🚑 **Tez Tibbiy Yordam:** 103 (yoki 112)\n\nNavbatchi akusherlarimiz sizni kutishmoqda!`,
        urgency: 'red',
        suggest_appointment: true,
        appointment_doctor: "Oqtosh Roddomi",
        action_type: 'emergency_call',
        emergency_phone: '+998972430124',
        should_notify_staff: true,
        suggested_actions: ["Harakatsiz yoting", "Tez yordam chaqiring", "Oqtosh Roddomiga qo'ng'iroq qiling"]
      };
    }

    // 2-QADAM: Kontekstni shakllantirish
    let ctxPrompt = '';
    if (input.pregnancy_context) {
      const p = input.pregnancy_context;
      ctxPrompt = `\nHOMILADORLIK HOLATI: ${p.first_name || 'Ona'}, ${p.weeks ? p.weeks + '-haftalik' : 'Muddat noma\'lum'}, ${p.trimester ? p.trimester + '-trimestr' : ''}. Shikoyatlar: ${p.complaints || 'yo\'q'}`;
    }

    const historyPart = input.history?.length
      ? "\n\nSuhbat tarixi:\n" + input.history.slice(-6).map((m) =>
          `${m.role === 'user' ? 'Ona' : 'Aziza AI'}: ${m.content}`
        ).join('\n')
      : '';

    try {
      const res = await llmJson(
        AZIZA_SYSTEM_PROMPT + ctxPrompt + historyPart,
        userMsg,
        { temperature: 0.1, timeoutMs: 12000 }
      );

      const urgency = ['red', 'yellow', 'green'].includes(res?.urgency) ? res.urgency : 'green';

      // Agar LLM tasodifan qizil deb belgilasa ham shoshilinch signal yuboriladi
      if (urgency === 'red') {
        void sendClinicEmergencyAlert({
          patientInfo: input.patient_info,
          gestationalWeek: input.pregnancy_context?.weeks,
          userMsg
        }).catch(err => console.error('[AZIZA LLM RED ALERT ERROR]:', err));
      }

      const reply = res?.reply || "Aziz onajon, salomatligingiz biz uchun muhim. Har qanday dori yoki vitaminni faqat shifokoringiz ko'rsatmasi bilan qabul qiling.";

      return {
        reply: reply + "\n\n_🌸 Oqtosh Klinikasi «Aziza AI» Akusherka Hamrohi_",
        urgency,
        suggest_appointment: Boolean(res?.suggest_appointment),
        appointment_doctor: res?.appointment_doctor || "Dr. Barno Musayeva",
        reason: res?.reason || null,
        suggested_actions: res?.suggested_actions || ["Shifokoringiz bilan maslahatlashing", "Kun tartibi va to'g'ri uyquga e'tibor bering"]
      };
    } catch (err) {
      return {
        reply: "Aziz onajon, hozirda aloqada biroz sekinlashuv kuzatildi. Har qanday shubha yoki noxush holatda bevosita klinikamiz qabulxonasiga murojaat qilishingizni so'raymiz: +998 97 243 01 24.\n\n_🌸 Oqtosh Klinikasi «Aziza AI»_",
        urgency: 'yellow',
        suggest_appointment: true,
        appointment_doctor: "Dr. Barno Musayeva",
        suggested_actions: ["Dr. Barno Musayeva qabuliga yoziling", "Tinch holatda dam oling"]
      };
    }
  }
};

export const MIDWIFE_AGENTS = [midwifeAgent];
