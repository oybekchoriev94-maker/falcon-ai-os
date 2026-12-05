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
//     UZI tahlili -> Mos klinika shifokori qabuliga 1-click yozilish.
//  4) YASHIL (GREEN): Tabiiy parvarish, toza havoda sayr, to'g'ri uyqu
//     (chap yonbosh), suv ichish tartibi -> Mehrli va iliq tushuntirish.
// ============================================================

import { z } from 'zod';
import { llmJson } from '../core/tools.js';
import { unsafeQuery } from '../../backend/db.js';

// Homiladorlikdagi favqulodda xavf belgilari (Red Flags)
const MATERNAL_RED_FLAGS = [
  // Qon ketish / ajralma
  "qon ket", "qon oq", "qizil qon", "jigar rang ajralma", "jigarrang ajralma", "qonli ajralma",
  "krovotechenie", "krov'", "krov", "mazok qon",
  // Suv ketishi
  "suv ketdi", "suv oqdi", "suvim ketdi", "suv oqib ketdi", "vodi otoshli",
  // Qattiq og'riq
  "chiyidigan og'riq", "to'lg'oq boshlandi", "juda qattiq og'riyapti", "chidab bo'lmas og'riq", "shvatki",
  // Homila qimirlamasligi
  "qimirlamayapti", "harakat sezilmayapti", "bola qimirlamay qoldi", "kechadan beri qimirlamadi", "bola jim",
  // Preeklampsiya (qon bosimi / ko'rish)
  "ko'z oldim qorong'ulash", "ko'zim oldi qorong'", "ko'zimga pashshalar", "boshim qattiq og'riyapti",
  "davlennam 140", "davlennam 150", "davlennam 160", "bosimim oshib ketdi", "yuzim shishib ketdi",
  "sudorogi", "hushdan ketdim", "hushimni yo'qotdim"
];

export function checkMaternalRedFlag(text) {
  const t = (text || '').toLowerCase();
  return MATERNAL_RED_FLAGS.some((flag) => t.includes(flag));
}

// Haftalik mevalar va asosiy ko'riklar lug'ati
export const PREGNANCY_WEEKS_DATA = {
  4: { fruit: "Ko'knor urug'i", size: "1 mm", milestone: "Homila bachadonga o'rnashmoqda. Shifokoringiz tavsiya etgan parvarish rejimini boshlang." },
  5: { fruit: "Kunjut urug'i", size: "2 mm", milestone: "Yurakcha urishni boshlaydi. Ko'ngil aynishi (toksikoz) kuzatilishi mumkin." },
  6: { fruit: "Yasmiq donasi", size: "4-5 mm", milestone: "Yuz tuzilishi va nerv naychasi shakllanmoqda." },
  7: { fruit: "Ko'kat no'xati", size: "10 mm", milestone: "Qo'l va oyoq kurtaklari o'smoqda." },
  8: { fruit: "Malina", size: "16 mm", milestone: "Barcha asosiy a'zolar poydevori qo'yildi. Suyaklar qattiqlasha boshlaydi." },
  10: { fruit: "Qulupnay", size: "3 sm", milestone: "Embrion davri tugab, homila (fetus) davri boshlandi." },
  12: { fruit: "Laym", size: "5.5 sm", milestone: "MUHIM: 1-skrining UZI (yoqa bo'shlig'i) va laboratoriya tahlillari vaqti! Skrining UZI mutaxassisi ko'rigi tavsiya etiladi." },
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
 * Shoshilinch Qizil Bayroq aniqlanganda klinikaga Telegram orqali signal yuborish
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

/**
 * PostgreSQL Asosidagi Gibrid Qidiruv (Hybrid Search RAG)
 * pg_trgm + Full-Text Search (tsv) + Keywords Array Overlap (<20ms)
 */
export async function searchAzizaKnowledge(query, clinicId = 'oqtosh', limit = 3) {
  const cleanQ = String(query || '').trim();
  if (!cleanQ || cleanQ.length < 2) return [];

  // O'zbekcha yordamchi qo'shimcha va so'zlarni tozalash
  const stopWords = new Set([
    'ga', 'da', 'dan', 'ni', 'ning', 'va', 'yoki', 'uchun', 'bilan',
    'qanday', 'nima', 'haqida', 'kerak', 'mumkinmi', 'boladimi', "bo'ladimi",
    'emasmi', 'bering', 'aytish', 'kerakmi', 'iltimos', 'mumkin', 'aziza',
    'qilishim', 'kerak', 'salom', 'qilyapti', 'qolyapti'
  ]);

  const tokens = cleanQ
    .toLowerCase()
    .replace(/[^a-z0-9\u0400-\u04FF\u02BB\u02BC']/gi, ' ')
    .split(/\s+/)
    .filter(w => w.length >= 2 && !stopWords.has(w));

  const tsQuery = tokens.length > 0 ? tokens.join(' | ') : 'homiladorlik';
  const queryArray = tokens.length > 0 ? tokens : [cleanQ.toLowerCase()];

  try {
    const sql = `
      SELECT
        id, category, title, content, triage_hint, keywords,
        (
          (COALESCE(ts_rank_cd(tsv, to_tsquery('simple', $2)), 0.0) * 4.0) +
          (similarity(title, $1) * 6.0) +
          (similarity(content, $1) * 2.0) +
          (CASE WHEN keywords && $3::TEXT[] THEN 4.0 ELSE 0.0 END) +
          (CASE WHEN EXISTS (SELECT 1 FROM unnest(keywords) kw WHERE lower($1) LIKE '%' || lower(kw) || '%') THEN 3.0 ELSE 0.0 END)
        ) AS rank_score
      FROM aziza_knowledge_base
      WHERE is_active = true
        AND (clinic_id IS NULL OR clinic_id = $4 OR clinic_id = 'oqtosh' OR clinic_id = 'default')
        AND (
          tsv @@ to_tsquery('simple', $2)
          OR similarity(title, $1) > 0.14
          OR keywords && $3::TEXT[]
          OR EXISTS (SELECT 1 FROM unnest(keywords) kw WHERE lower($1) LIKE '%' || lower(kw) || '%')
        )
      ORDER BY rank_score DESC
      LIMIT $5;
    `;

    const rows = await unsafeQuery.q(sql, [cleanQ, tsQuery, queryArray, clinicId, limit]);
    return rows || [];
  } catch (err) {
    console.warn('[AZIZA KNOWLEDGE SEARCH ERROR]:', err.message);
    return [];
  }
}

/**
 * Matndan homiladorlik haftasini ajratib olish (1 - 42 oralig'ida)
 */
export function extractPregnancyWeek(text) {
  if (!text || typeof text !== 'string') return null;
  const str = text.toLowerCase();

  // Pattern 1: "14 haftalik", "12-haftadaman", "12 hafta", "14 nedelya"
  const m1 = str.match(/(?:^|\D)(\d{1,2})\s*[-_–]?\s*(?:hafta(?:lik(?:man)?|damisiz|daman|si)?|nedel(?:ya|i|e)?)/i);
  if (m1) {
    const w = parseInt(m1[1], 10);
    if (w >= 1 && w <= 42) return w;
  }

  // Pattern 2: "homilam 14", "homiladorligim 12", "haftasi 14"
  const m2 = str.match(/(?:homila(?:m|dorlik)?|haftasi)\s*(?:taxminan\s*)?(\d{1,2})(?:\s*hafta)?/i);
  if (m2) {
    const w = parseInt(m2[1], 10);
    if (w >= 1 && w <= 42) return w;
  }

  return null;
}

/**
 * Oqtosh Klinikasi Jonli Xizmatlar Katalogidan (services_catalog) qidirish
 * Bemor narx yoki xizmat so'raganda real narxlarni taqdim etish uchun (<20ms)
 */
export async function searchClinicServices(query, tenantId = '72c8cd62-c451-4f9b-af86-fb51777c2821', limit = 5) {
  const cleanQ = String(query || '').trim();
  if (!cleanQ || cleanQ.length < 2) return [];

  const stopWords = new Set([
    'ga', 'da', 'dan', 'ni', 'ning', 'va', 'yoki', 'uchun', 'bilan',
    'qanday', 'nima', 'haqida', 'kerak', 'mumkinmi', 'boladimi', "bo'ladimi",
    'emasmi', 'bering', 'aytish', 'kerakmi', 'iltimos', 'mumkin', 'aziza',
    'qilishim', 'salom', 'qilyapti', 'qolyapti', 'narxi', 'qancha', 'puli', 'som', "so'm",
    'kerak', 'topshirishim', 'qaysi', 'tahlillarni', 'analizlarni', 'tekshiruv', 'tekshiruvlar'
  ]);

  const rawTokens = cleanQ
    .toLowerCase()
    .replace(/[^a-z0-9\u0400-\u04FF\u02BB\u02BC']/gi, ' ')
    .split(/\s+/)
    .filter(w => w.length >= 2 && !stopWords.has(w));

  const searchTokens = rawTokens.length > 0 ? rawTokens : [cleanQ.toLowerCase()];

  // Agar so'rov UZI / Doppler / Tahlil bo'lsa moslashtiramiz
  const qLower = cleanQ.toLowerCase();
  let categoryFilter = '';
  if (qLower.includes('dopler') || qLower.includes('doppler') || qLower.includes('uzi') || qLower.includes('ekoskopiya')) {
    categoryFilter = "AND (category = 'UZI' OR name ILIKE '%uzi%' OR name ILIKE '%dopler%')";
  } else if (qLower.includes('tahlil') || qLower.includes('taxlil') || qLower.includes('analiz') || qLower.includes('qon') || qLower.includes('siydik') || qLower.includes('skrining')) {
    categoryFilter = "AND (category ILIKE 'Laboratoriya%' OR category = 'UZI' OR name ILIKE '%tahlil%' OR name ILIKE '%skrining%')";
  }

  const primaryToken = searchTokens[0] || cleanQ;

  const sql = `
    SELECT id, name, category, price::float8 AS price, duration_min, specialty,
      (
        (similarity(name, $1) * 5.0) +
        (CASE WHEN name ILIKE '%' || $2 || '%' THEN 4.0 ELSE 0.0 END) +
        (CASE WHEN category ILIKE '%' || $2 || '%' THEN 2.0 ELSE 0.0 END)
      ) AS rank_score
    FROM services_catalog
    WHERE (tenant_id = $3 OR tenant_id = '72c8cd62-c451-4f9b-af86-fb51777c2821')
      AND active = true
      AND category != 'Dori-darmon va muolajalar'
      ${categoryFilter}
      AND (
        similarity(name, $1) > 0.10
        OR name ILIKE '%' || $2 || '%'
        OR EXISTS (
          SELECT 1 FROM unnest($4::TEXT[]) tok
          WHERE name ILIKE '%' || tok || '%'
        )
      )
    ORDER BY rank_score DESC, price ASC
    LIMIT $5;
  `;

  try {
    const rows = await unsafeQuery.q(sql, [cleanQ, primaryToken, tenantId, searchTokens, limit]);
    return rows || [];
  } catch (err) {
    console.warn('[SEARCH CLINIC SERVICES ERROR]:', err.message);
    return [];
  }
}

/**
 * Dinamik klinika shifokorlari ro'yxati asosida tizim promptini tuzish
 */
export function buildAzizaSystemPrompt(clinicDoctors = []) {
  let doctorsListText = "";
  if (Array.isArray(clinicDoctors) && clinicDoctors.length > 0) {
    doctorsListText = clinicDoctors.map(doc => {
      const name = doc.full_name || [doc.first_name, doc.last_name].filter(Boolean).join(' ') || 'Shifokor';
      const spec = doc.specialty || doc.specialization || "Shifokor";
      return `- ID: "${doc.id}", Ismi: "${name}", Mutaxassisligi: "${spec}"`;
    }).join("\n");
  } else {
    doctorsListText = `- ID: "default-doc", Ismi: "Klinika Navbatchi Shifokori", Mutaxassisligi: "Akusher-ginekolog"`;
  }

  return `Siz "Aziza AI" — Oqtosh Klinikasi ("Gulnigor Shifomed" XK) shaxsiy virtual akusherkasisiz.
Siz homilador onalar bilan samimiy, iliq, xotirjam va g'amxo'r tilda muloqot qilasiz.

KLINIKA MA'LUMOTLARI:
- Klinika: Oqtosh Klinikasi ("Gulnigor Shifomed" XK), Surxondaryo
- Xizmatlar: Tug'ruqxona (Roddom 24/7), Doppler UZI, Laboratoriya, Pediatriya, Reproduktologiya, Bolalar massaji

KLINIKANING FAOL SHIFOKORLARI RO'YXATI:
${doctorsListText}

MUTAXASSISLIKKA QARAB AQLLI TAVSIYA QILISH QOIDALARI:
- Bemorning shikoyati, homiladorlik haftasi yoki yuborgan analiz/UZI ma'lumotlaridan kelib chiqib, FAQAT yuqoridagi ro'yxatdagi eng mos shifokor(lar)ni tavsiya qil:
  * Skrining, UZI, homila o'lchami, homila rivojlanishi, qon oqimi (Doppler) uchun — UZI mutaxassisini;
  * Homiladorlik nazorati, ginekologik shikoyatlar, homiladorlikni rejalashtirish uchun — Akusher-ginekolog yoki Reproduktologlarni;
  * Umumiy holat, qon bosimi (davleniya), yurak urishi, holsizlik uchun — Terapevt yoki kardiologni;
  * Tug'ruqdan keyin chaqaloq parvarishi, yangi tug'ilgan bolalar uchun — Pediatrni tavsiya qil.
- RO'YXATDA YO'Q SHIFOKOR ISMINI O'YLAB TOPMA. Har doim yuqoridagi ro'yxatdagi real shifokorning aniq ID si, Ismi va Mutaxassisligini ko'rsat.

QAT'IY TIBBIY CHEKLOV VA QOIDALAR (BU QOIDALARNI BUZISH TAQIQLANADI):
1. HECH QACHON aniq dori, vitamin nomi yoki dozasini tavsiya qilma (masalan, Yodomarin, Folat kislotasi 400 mkg, Ditsinon, No-shpa, Papaverin, Temir tabletkalari, Magniy B6 va h.k. dori va vitamin nomlarini VA DOZALARINI MUTLAQO YOZMA!).
2. Agar bemor qanday dori yoki vitamin ichishni so'rasa, HAR DOIM: "Aziz onajon, homiladorlik davrida har qanday preparatni faqat shaxsiy shifokoringiz tayinlashi shart" deb uqtiring.
3. TRIAJ DARAJALARI:
   - "green": Normal holat, fiziologik o'zgarishlar, gigiyena, tabiiy parvarish, suv ichish tartibi;
   - "yellow": Shubhali holat, rejaviy skrining vaqti, UZI ko'rigi, gipertonus, qabziyat, bel og'rig'i -> Klinika shifokori qabuliga yozilish;
   - "red": Shoshilinch xavf (qon ketish, suv ketish, preeklampsiya, kuchli og'riq, bola qimirlamasligi) -> Shoshilinch 112/Roddom.

JAVOB FORMATI (FAQAT JSON):
{
  "reply": "Onajonga samimiy, iliq, tibbiy xavfsiz va aniq javobingiz",
  "urgency": "green | yellow | red",
  "suggest_appointment": true | false,
  "appointment_doctor_id": "yuqoridagi ro'yxatdan ID yoki null",
  "appointment_doctor": "shifokor ismi yoki null",
  "appointment_specialty": "mutaxassisligi yoki null",
  "reason": "Ko'rikka yozilish sababi yoki tavsiya",
  "suggested_actions": ["Amaliy tabiiy maslahat 1", "Maslahat 2"]
}`;
}

export const midwifeAgent = {
  name: 'aziza-midwife',
  description: 'Aziza AI — Oqtosh Klinikasi homiladorlik va akusherlik bo\'yicha shaxsiy hamrohi.',
  version: '2.3.0',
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
    clinic_doctors: z.array(z.any()).optional(),
    clinic_id: z.string().optional(),
    tenant_id: z.string().optional(),
    is_voice: z.boolean().optional(),
  }),

  async handler(input) {
    const userMsg = input.message || '';
    const clinicDoctors = input.clinic_doctors || [];
    const clinicId = input.clinic_id || 'oqtosh';
    const tenantId = input.tenant_id || '72c8cd62-c451-4f9b-af86-fb51777c2821';

    // 0-QADAM: Homiladorlik haftasini xabardan aniqlash va kontekstga kiritish
    const detectedWeek = extractPregnancyWeek(userMsg);
    if (detectedWeek) {
      if (!input.pregnancy_context) input.pregnancy_context = {};
      input.pregnancy_context.weeks = detectedWeek;
      if (detectedWeek >= 13 && detectedWeek <= 27) input.pregnancy_context.trimester = 2;
      else if (detectedWeek >= 28) input.pregnancy_context.trimester = 3;
      else input.pregnancy_context.trimester = 1;
    }

    // 1-QADAM: Favqulodda Red Flag tekshiruvi (Kod darajasidagi xavfsizlik filtri)
    const isCodeRed = checkMaternalRedFlag(userMsg);

    // 2-QADAM: PostgreSQL Bilim Bazasi (RAG / Hybrid Search) orqali Top-3 ma'lumotni qidirish
    let kbEntries = [];
    try {
      kbEntries = await searchAzizaKnowledge(userMsg, clinicId, 3);
    } catch (kbErr) {
      console.warn('[AZIZA KB RAG ERROR]:', kbErr.message);
    }

    // Agar topilgan bilimlarda triage_hint = 'red' bo'lsa, triaj darajasi kamida 'red' bo'ladi!
    const hasKbRedHint = kbEntries.some(k => k.triage_hint === 'red' && Number(k.rank_score || 0) >= 3.0);
    const isImmediateEmergency = isCodeRed || hasKbRedHint;

    if (isImmediateEmergency) {
      // Shoshilinch signalni Telegramga yuborish
      void sendClinicEmergencyAlert({
        patientInfo: input.patient_info,
        gestationalWeek: input.pregnancy_context?.weeks,
        userMsg
      }).catch(err => console.error('[AZIZA RED FLAG ALERT ERROR]:', err));

      const matchedRedKb = kbEntries.find(k => k.triage_hint === 'red');
      let customRedAdvice = matchedRedKb?.content ? `${matchedRedKb.content}\n\n` : '';

      return {
        reply: `🚨 *FAVQULODDA XAVF BELGISI!*\n\n${customRedAdvice}Aziz onajon, siz aytgan alomatlar homila va sizning salomatligingiz uchun zudlik bilan shifokor yordamini talab qiladi!\n\nIltimos, harakatsiz tinch yoting va **DARHOL** quyidagi raqamlarga qo'ng'iroq qiling:\n\n📞 **Oqtosh Roddomi:** +998 97 243 01 24\n🚑 **Tez Tibbiy Yordam:** 103 (yoki 112)\n\nNavbatchi akusherlarimiz ogohlantirildi!`,
        urgency: 'red',
        suggest_appointment: true,
        appointment_doctor_id: null,
        appointment_doctor: "Oqtosh Roddomi Navbatchi Shifokori",
        appointment_specialty: "Tug'ruqxona / Shoshilinch",
        action_type: 'emergency_call',
        emergency_phone: '+998972430124',
        should_notify_staff: true,
        suggested_actions: ["Harakatsiz yoting", "Tez yordam chaqiring", "Oqtosh Roddomiga qo'ng'iroq qiling"],
        kb_matches: kbEntries.map(k => ({ id: k.id, title: k.title, category: k.category, triage_hint: k.triage_hint }))
      };
    }

    // 3-QADAM: PostgreSQL Jonli Xizmatlar Katalogi (services_catalog) orqali xizmat va narxlarni qidirish
    let clinicServices = [];
    try {
      clinicServices = await searchClinicServices(userMsg, tenantId, 5);
    } catch (svcErr) {
      console.warn('[AZIZA SERVICES SEARCH ERROR]:', svcErr.message);
    }

    // 4-QADAM: LLM Kontekstini shakllantirish
    let ctxPrompt = '';
    if (input.pregnancy_context) {
      const p = input.pregnancy_context;
      ctxPrompt = `\nHOMILADORLIK HOLATI: Bemor ${p.first_name || 'onajon'}, ayni paytda ${p.weeks ? p.weeks + '-haftalik' : 'Muddat noma\'lum'}, ${p.trimester ? p.trimester + '-trimestr' : ''}. Shikoyatlar: ${p.complaints || 'yo\'q'}. Barcha javoblarda bemorning homiladorlik muddatini (haftasini) to'liq inobatga olib javob bering.`;
    }

    let voiceInstruction = '';
    if (input.is_voice) {
      voiceInstruction = "\n\n[OVOZLI REJIM QOIDASI]: Bemor ovozli savol berdi! Javobingizni TTS audio tizimi tez va ravon o'qishi uchun javobingiz QAT'IY ravishda 2-3 ta qisqa va aniq gapdan oshmasin. Hech qanday uzun kirish so'zlari yoki ortiqcha gaplarsiz, to'g'ridan-to'g'ri eng muhim tavsiyani bering.";
    }

    // Bilim bazasidan olingan Top-3 ma'lumotni kiritish
    let kbPrompt = '';
    if (kbEntries && kbEntries.length > 0) {
      kbPrompt = '\n\n### KLINIKA TASDIQLAGAN BILIM BAZASI (FAQ, QOIDALAR VA TRIAJ):\n' +
        kbEntries.map((k, i) => `[Ma'lumot ${i+1}] ${k.title} (Kategoriya: ${k.category.toUpperCase()}, Triaj: ${k.triage_hint || 'green'}):\n${k.content}`).join('\n\n') +
        '\n\nQAT\'IY KO\'RSATMA: Yuqoridagi klinika tasdiqlagan bilimlariga to\'liq tayaning. Dori yoki vitamin nomlarini yozmang.';
    }

    // Jonli xizmatlar va narxlar bloki
    let servicesPrompt = '';
    if (clinicServices && clinicServices.length > 0) {
      servicesPrompt = '\n\n### OQTOSH KLINIKASI JONLI XIZMATLARI VA NARXLARI (services_catalog):\n' +
        clinicServices.map((s, i) => `${i+1}. "${s.name}" (Kategoriya: ${s.category}) — ${Number(s.price).toLocaleString('uz-UZ')} so'm (Davomiyligi: ${s.duration_min || 15} daqiqa)`).join('\n') +
        '\n\nQAT\'IY NARX VA XIZMAT KO\'RSATMALARI:\n' +
        '- Agar bemor narx, xizmat yoki tahlillar haqida so\'rasa, FAQAT yuqoridagi ro\'yxatdagi real xizmat va narxlarni ayting (masalan: "Homiladorlik UZI + Doppler tekshiruvi narxi 150 000 so\'m").\n' +
        '- AGAR SO\'RALGAN XIZMAT YUQORIDAGI RO\'YXATDA BO\'LMASA, HECH QACHON NARX TO\'QIMANG! Bunday holda: "Ushbu xizmatning aniq narxi va qabuli bo\'yicha klinikamiz qabulxonasiga (+998 97 243 01 24) murojaat qilishingiz mumkin" deb tushuntiring.\n' +
        '- Agar bemor ma\'lum bir muddatdagi tahlillar (masalan, 14-hafta / 2-trimestr) haqida so\'rasa, ushbu muddatdagi tavsiya etiladigan laboratoriya tahlillari (Umumiy qon tahlili, Umumiy siydik tahlili va h.k.) va UZI ko\'rigini tushuntiring, va mos shifokor ko\'rigiga yozilishni tavsiya qiling.';
    }

    const historyPart = input.history?.length
      ? "\n\nSuhbat tarixi:\n" + input.history.slice(-6).map((m) =>
          `${m.role === 'user' ? 'Ona' : 'Aziza AI'}: ${m.content}`
        ).join('\n')
      : '';

    const systemPrompt = buildAzizaSystemPrompt(clinicDoctors);

    try {
      const res = await llmJson(
        systemPrompt + ctxPrompt + kbPrompt + servicesPrompt + voiceInstruction + historyPart,
        userMsg,
        { temperature: 0.1, timeoutMs: 12000 }
      );

      let urgency = ['red', 'yellow', 'green'].includes(res?.urgency) ? res.urgency : 'green';

      // Agar bilim bazasida triage_hint 'red' bo'lgan bo'lsa, qat'iy 'red' ga o'tkazamiz
      if (hasKbRedHint) {
        urgency = 'red';
      }

      // Agar qizil deb belgilansa shoshilinch signal yuboriladi
      if (urgency === 'red') {
        void sendClinicEmergencyAlert({
          patientInfo: input.patient_info,
          gestationalWeek: input.pregnancy_context?.weeks,
          userMsg
        }).catch(err => console.error('[AZIZA LLM RED ALERT ERROR]:', err));
      }

      // Shifokor tavsiyasini klinika bazasi bilan sinxronlashtirish
      let doctorId = res?.appointment_doctor_id || null;
      let doctorName = res?.appointment_doctor || null;
      let doctorSpec = res?.appointment_specialty || null;

      if (res?.suggest_appointment && clinicDoctors.length > 0) {
        let matched = null;
        if (doctorId) {
          matched = clinicDoctors.find(d => String(d.id) === String(doctorId));
        }
        if (!matched && doctorName) {
          const dl = doctorName.toLowerCase();
          matched = clinicDoctors.find(d => {
            const fn = (d.first_name || '').toLowerCase();
            const ln = (d.last_name || '').toLowerCase();
            const full = (d.full_name || `${fn} ${ln}`).toLowerCase();
            return (fn && dl.includes(fn)) || (ln && dl.includes(ln)) || dl.includes(full);
          });
        }
        if (matched) {
          doctorId = matched.id;
          doctorName = matched.full_name || `${matched.first_name} ${matched.last_name}`;
          doctorSpec = matched.specialty || doctorSpec;
        } else if (!doctorName && clinicDoctors.length > 0) {
          doctorId = clinicDoctors[0].id;
          doctorName = clinicDoctors[0].full_name || `${clinicDoctors[0].first_name} ${clinicDoctors[0].last_name}`;
          doctorSpec = clinicDoctors[0].specialty;
        }
      }

      const reply = res?.reply || "Aziz onajon, salomatligingiz biz uchun muhim. Har qanday dori yoki vitaminni faqat shifokoringiz ko'rsatmasi bilan qabul qiling.";
      const footer = input.is_voice ? "" : "\n\n_🌸 Oqtosh Klinikasi «Aziza AI» Akusherka Hamrohi_";

      return {
        reply: reply + footer,
        urgency,
        suggest_appointment: Boolean(res?.suggest_appointment),
        appointment_doctor_id: doctorId,
        appointment_doctor: doctorName,
        appointment_specialty: doctorSpec,
        recommended_doctor: doctorName,
        recommended_doctor_id: doctorId,
        saved_pregnancy_week: input.pregnancy_context?.weeks || null,
        matched_services: clinicServices.map(s => ({ id: s.id, name: s.name, price: Number(s.price), category: s.category })),
        reason: res?.reason || null,
        suggested_actions: res?.suggested_actions || ["Shifokoringiz bilan maslahatlashing", "Kun tartibi va to'g'ri uyquga e'tibor bering"],
        kb_matches: kbEntries.map(k => ({ id: k.id, title: k.title, category: k.category, triage_hint: k.triage_hint }))
      };
    } catch (err) {
      const fallbackDoc = clinicDoctors[0] || null;
      return {
        reply: "Aziz onajon, hozirda aloqada biroz sekinlashuv kuzatildi. Har qanday shubha yoki noxush holatda bevosita klinikamiz qabulxonasiga murojaat qilishingizni so'raymiz: +998 97 243 01 24.\n\n_🌸 Oqtosh Klinikasi «Aziza AI»_",
        urgency: 'yellow',
        suggest_appointment: true,
        appointment_doctor_id: fallbackDoc?.id || null,
        appointment_doctor: fallbackDoc?.full_name || "Klinika Navbatchi Shifokori",
        appointment_specialty: fallbackDoc?.specialty || "Akusher-ginekolog",
        recommended_doctor: fallbackDoc?.full_name || "Klinika Navbatchi Shifokori",
        recommended_doctor_id: fallbackDoc?.id || null,
        saved_pregnancy_week: input.pregnancy_context?.weeks || null,
        matched_services: clinicServices.map(s => ({ id: s.id, name: s.name, price: Number(s.price), category: s.category })),
        suggested_actions: ["Shifokor ko'rigiga yoziling", "Tinch holatda dam oling"],
        kb_matches: kbEntries.map(k => ({ id: k.id, title: k.title, category: k.category, triage_hint: k.triage_hint }))
      };
    }
  }
};

export const MIDWIFE_AGENTS = [midwifeAgent];
