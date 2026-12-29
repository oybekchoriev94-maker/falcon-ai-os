// ============================================================
// FALCON AI OS — "AZIZA AI": Oqtosh Klinikasi Shaxsiy AI Akusherkasi
//
// Homilador ayollarning savollariga javob beradi. Til modeli
// ISHLATILMAYDI: lokal model o'zbekcha tibbiy savollarda xato javob
// berardi (1-skriningni "6-8" degan, to'g'risi 11-13 hafta).
//
//  1) QIZIL belgi (qon ketish, suv ketishi, kuchli og'riq, homila
//     qimirlamasligi, preeklampsiya, isitma) -> 103 / Roddom raqami
//     va navbatchi guruhga signal.
//  2) Dori, vitamin, doza -> faqat shifokorga yo'naltirish.
//  3) Narx -> faqat klinika katalogidan.
//  4) Qolgani -> shifokor tasdiqlagan bilim bazasi (is_active).
//     Mos javob bo'lmasa, taxmin qilinmaydi.
// ============================================================

import { z } from 'zod';
import { unsafeQuery } from '../../backend/db.js';
import { normalizeNumbersInText } from '../../backend/services/itn-normalizer.js';
import {
  fold, loadCatalog, matchBooking, parseDate, parseTime, todayInTashkent,
} from '../../backend/services/voice-booking.js';

const CLINIC_PHONE = '+998 88 849 03 30';
const MAX_SERVICES = 6;
const dbPool = { query: async (sql, params) => ({ rows: await unsafeQuery.q(sql, params) }) };

// Doimiy javoblarning o'qiladigan matni (aziza-voice.js oldindan yozilganini chaladi).
// Telefon raqami o'qilmaydi — u ekranda tugma bo'lib turadi.
export const SPOKEN = {
  emergency: "Aziz onajon, bu belgilar zudlik bilan shifokor ko'rigini talab qiladi. Yoting va darhol 103 ga yoki tug'ruqxonamizga qo'ng'iroq qiling. Raqam ekranda turibdi.",
  greeting: "Assalomu alaykum, aziz onajon! Homiladorlik, ko'riklar yoki xizmat narxlari haqida so'rang. Qabulga ham yozib qo'yaman.",
  drug: "Aziz onajon, homiladorlikda har qanday dori va vitaminni faqat shifokoringiz tayinlaydi. Men dori nomi yoki dozasini aytmayman. Shifokor qabuliga yoziling.",
  booking: "Yozib qo'yaman. Xizmatni tanlang, keyin vaqtni tasdiqlaysiz.",
  unanswered: "Aziz onajon, bu savolga shifokorlarimiz tasdiqlagan javobim hali yo'q. Shifokor qabuliga yoziling yoki klinikaga qo'ng'iroq qiling.",
};

// Favqulodda belgilar. fold() dan o'tgan matnda qidiriladi: kirill → lotin,
// apostrof yo'q, q → k, x → h, qo'sh harf bitta ("qattiq" → "katik").
// Shubhada ortiqcha ogohlantirish — o'tkazib yuborishdan yaxshi.
const RED_FLAGS = [
  // Qon ketish. "qon oqimi" (Doppler) bu yerga tushmaydi.
  /\bkon(im|lar)? (ket|ok(di|yap|ib|moka)|kel(di|yap|ib))/, /\bkonli\b/, /kizil kon/, /\bkon(li)? mazok|mazok kon/,
  /jigar ?rang (ajralma|suyuk)/, /krovotech/, /\bkrov (idet|poshla|techet)/,
  // Suv ketishi
  /\bsuv(im|i|lar|larim)? (ket|ok(di|yap|ib)|kel(di|yap))/, /vod[iy] (otosh|ot)/,
  // Kuchli og'riq (tish og'rig'i — alohida savol), to'lg'oq
  /^(?!.*\btish).*(katik|kuchli|chidab bolma\w*)( \w+)? ogri/, /chiyidigan ogri/,
  /tolgo[kg]\w* (boshland|boshlanyap|tutyap|tutdi|keldi)/, /shvatk/,
  // Homila harakati
  /kimirlama/, /harakat\w* (sezilma|yok|kamay)/, /\bbola\w* jim/, /ne shevelitsya/,
  // Preeklampsiya
  /koz\w* old\w* korong/, /korongilash/, /pashsha/, /yuz\w* shish/, /sudorog|tutkanok/, /hush\w* (ket|yokot)/,
  /(davlen|bosim)\w*\D{0,20}(1[4-9]\d|2\d\d)/, /bosim\w* (juda )?(osh|kotaril|baland)/,
  // Isitma
  /(harorat|isitma|temperatura)\w*\D{0,20}(3[89]|4[01])/,
];

export function checkMaternalRedFlag(text) {
  const t = fold(normalizeNumbersInText(String(text || '')));
  return RED_FLAGS.some((re) => re.test(t));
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
  const chatId = process.env.CLINIC_EMERGENCY_CHAT_ID;
  if (!token || !chatId) {
    console.warn('[AZIZA AI ALERT] Telegram token yoki CLINIC_EMERGENCY_CHAT_ID sozlanmagan');
    return false;
  }

  const now = new Date();
  const timeStr = now.toLocaleDateString('uz-UZ', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tashkent'
  });

  const patientDisplay = patientInfo?.name
    ? `${patientInfo.name}${patientInfo.phone ? ' (' + patientInfo.phone + ')' : (patientInfo.username ? ' (' + patientInfo.username + ')' : '')}`
    : 'Homilador ayol (Mehmon)';

  const weekDisplay = gestationalWeek ? `${gestationalWeek}-hafta` : "Ko'rsatilmagan";

  // Oddiy matn: Markdown bo'lsa, bemor yozgan "_" yoki "*" xabarni yubortirmasdi.
  const alertText =
    `🚨 SHOSHILINCH SIGNAL (AZIZA AI)\n\n` +
    `👤 Bemor: ${patientDisplay}\n` +
    `🤰 Muddat: ${weekDisplay}\n` +
    `⚠️ Xabar: "${userMsg}"\n` +
    `🕒 Vaqt: ${timeStr}\n\n` +
    `🏥 Navbatchi shifokor bemor bilan zudlik bilan bog'lansin!`;

  try {
    const url = `https://api.telegram.org/bot${token}/sendMessage`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: alertText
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

/** Shifokor tasdiqlagan (is_active) javoblar. */
async function loadKnowledge(clinicId) {
  return unsafeQuery.q(
    `SELECT id, category, title, content, triage_hint, keywords
       FROM aziza_knowledge_base
      WHERE is_active = true AND (clinic_id IS NULL OR LOWER(clinic_id) = LOWER($1) OR clinic_id = 'default')`,
    [clinicId]
  );
}

const STOP = new Set([
  'men', 'menga', 'meni', 'mening', 'uchun', 'bilan', 'kerak', 'kerakmi', 'nima', 'kanday', 'kilish', 'kilsam', 'kilay',
  'kilishim', 'kilinadi', 'boladi', 'boladimi', 'bolsa', 'mumkin', 'mumkinmi', 'hakida', 'ayting', 'iltimos', 'aziza',
  'salom', 'asalomu', 'alaykum', 'va', 'yoki', 'bu', 'shu', 'ham', 'esa', 'homiladorlikda', 'homiladorlik', 'homilador',
  'homiladorman', 'ayol', 'hafta', 'haftada', 'haftalik', 'haftadaman', 'haftalikman', 'yahshi', 'juda', 'nega', 'davrida',
  'eng', 'kaysi', 'kuniga', 'havfsiz', 'mumkinmikan', 'bor', 'yok', 'endi', 'hozir', 'bir',
]);
const kbWords = (t) => fold(t).split(' ').filter((w) => w && !STOP.has(w));

// O'zbekcha qo'shimchalar: "uxlasam" ~ "uxlash", "tahlilga" ~ "tahlil"
function sameStem(a, b) {
  if (a === b) return true;
  if (/^\d/.test(a) || /^\d/.test(b)) return false;
  const min = Math.min(a.length, b.length);
  if (min < 3) return false;
  // Qisqa o'zak faqat kelishik qo'shimchasi bilan: "uziga" ~ "uzi", lekin "ichsam" ≠ "ich"
  if (min === 3) return /^(ga|da|dan|ni|ning|im|imda|si|i)$/.test((a.length > b.length ? a : b).slice(3)) && a.slice(0, 3) === b.slice(0, 3);
  let n = 0;
  while (n < min && a[n] === b[n]) n += 1;
  return n >= Math.max(3, Math.min(min, 6) - (min > 4 ? 2 : 0));
}

/**
 * Savolga mos tasdiqlangan yozuvni topadi. Kamyob so'z ("glyukoza")
 * ko'p yozuvda uchraydigan so'zdan ("uzi") og'irroq. Savolning yarmidan
 * kami mos kelsa — javob berilmaydi.
 * @returns {Array} eng mos yozuvlar; bittadan ko'p bo'lsa — savol noaniq
 */
export function matchKnowledge(text, entries) {
  const exact = entries.find((e) => fold(e.title) === fold(text));
  if (exact) return [exact];
  const asked = [...new Set(kbWords(text))];
  if (!asked.length || !entries.length) return [];

  const vocab = entries.map((e) => [...new Set(kbWords([e.title, ...(e.keywords || [])].join(' ')))]);
  const weights = asked.map((w) => {
    const df = vocab.filter((v) => v.some((x) => sameStem(w, x))).length;
    return Math.log(1 + entries.length / Math.max(df, 1));
  });
  const total = weights.reduce((a, b) => a + b, 0);
  const scored = entries
    .map((entry, i) => ({
      entry,
      score: asked.reduce((sum, w, k) => sum + (vocab[i].some((x) => sameStem(w, x)) ? weights[k] : 0), 0) / total,
    }))
    .filter((x) => x.score > 0.5)
    .sort((a, b) => b.score - a.score);
  return scored.filter((x) => x.score >= scored[0].score - 0.05).slice(0, 3).map((x) => x.entry);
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
 * Ayol O'Z muddatini aytganmi: "14 haftalikman", "homilam 12 hafta", "14 hafta".
 * "30 haftada nima bo'ladi?" — savol, muddat emas: kartaga yozilmaydi va
 * eslatmalar noto'g'ri haftaga ketib qolmaydi.
 */
export function statedOwnWeek(text) {
  const week = extractPregnancyWeek(text);
  if (!week) return null;
  const t = fold(text);
  return /haft\w*man\b|\bhomila(m|dorligim)\b|\bmudat(im|)\b|^\d{1,2} haft(a|alik)$/.test(t) ? week : null;
}

// Yozilish niyati. "yozib bering" (retsept) va "yozilgan" bu yerga tushmaydi.
const WANTS_BOOKING = /\byoz(ing|dir|ib koy)|\byozil(ish|mok|sam|ay|aman|sa)|\bkabul(ga|iga) (yoz|bor|kel)|\bnavbat (ol|kerak|bor)|\bband kil|\bzapis|\b(bor|korin|tush)mokchi/;
const NO_DOCTOR_LIST = { uzi: 'uzi', laboratoriya: 'laborant', rentgen: 'rentgen' };

const ASKS_DRUG = /\b(dori|tabletka|vitamin|preparat|ukol|antibiotik|yodomarin|foli|noshpa|no shpa|paratsetamol|duphaston|utrojestan|magniy|lekarstv)/;
const ASKS_PRICE = /\bnarh|\bpuli\b|necha (pul|som)|kancha (tur|pul|som)|kanchadan|skolko|stoit/;
const GREETING = /^(asalomu? ?alaykum|asalom|salom|zdravstvuyte|privet)( aziza| yahshimisiz| kalaysiz)*$/;

// Mos shifokor: skrining/UZI — UZI mutaxassisi, qolgani — akusher-ginekolog/reproduktolog
function pickDoctor(text, doctors) {
  const want = /uzi|skrining|dop+ler/.test(fold(text)) ? /uzi/i : /ginekolog|reproduktolog/i;
  return doctors.find((d) => want.test(d.specialty || d.specialization || '')) || null;
}

export const midwifeAgent = {
  name: 'aziza-midwife',
  description: 'Aziza AI — Oqtosh Klinikasi homiladorlik va akusherlik bo\'yicha shaxsiy hamrohi.',
  version: '3.0.0',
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

  /**
   * Aziza tibbiy matnni O'ZI TUZMAYDI: javob faqat shifokor tasdiqlagan
   * bilim bazasidan, narx faqat klinika katalogidan olinadi. Mos javob
   * bo'lmasa shuni ochiq aytadi va shifokorga yo'naltiradi.
   */
  async handler(input) {
    const userMsg = String(input.message || '');
    const doctors = input.clinic_doctors || [];
    const week = statedOwnWeek(userMsg) || input.pregnancy_context?.weeks || null;

    if (checkMaternalRedFlag(userMsg)) return emergencyReply(input, userMsg, week);

    const t = fold(userMsg);
    const doctor = pickDoctor(userMsg, doctors);
    const answer = (reply, { urgency = 'green', suggest = false, ...extra } = {}) => ({
      reply,
      urgency,
      suggest_appointment: Boolean(suggest && doctor),
      appointment_doctor_id: suggest ? doctor?.id || null : null,
      appointment_doctor: suggest ? doctor?.full_name || null : null,
      appointment_specialty: suggest ? doctor?.specialty || null : null,
      saved_pregnancy_week: week,
      reason: null,
      ...extra,
    });

    if (GREETING.test(t)) return answer(SPOKEN.greeting, { speech: SPOKEN.greeting });

    const knowledge = await loadKnowledge(input.clinic_id || 'oqtosh');
    // Shifokor "red" yozuvga kiritgan ibora (kamida ikki so'z) ham favqulodda belgi
    const red = knowledge.filter((k) => k.triage_hint === 'red');
    if (red.some((k) => (k.keywords || []).map(fold).some((p) => p.includes(' ') && t.includes(p)))) {
      return emergencyReply(input, userMsg, week);
    }
    if (ASKS_DRUG.test(t)) return answer(SPOKEN.drug, { urgency: 'yellow', suggest: true, speech: SPOKEN.drug });

    const wantsBooking = WANTS_BOOKING.test(t);
    if (wantsBooking || ASKS_PRICE.test(t)) {
      const catalog = await loadCatalog(dbPool, input.tenant_id);
      const booking = bookingOffer(userMsg, catalog);
      if (!wantsBooking) return answer(priceReply(booking), booking.services.length ? { booking } : {});
      if (booking.services.length > MAX_SERVICES) {
        return answer('Bunday xizmat bir nechta. Aniq nomini ayting yoki quyidan tanlang.', {
          choices: booking.services.slice(0, MAX_SERVICES).map((s) => `${s.name}: yozing`),
        });
      }
      if (booking.services.length) {
        return answer(SPOKEN.booking, { booking, speech: SPOKEN.booking });
      }
    }

    const found = matchKnowledge(userMsg, knowledge.filter((k) => k.triage_hint !== 'red'));
    if (found.length === 1) {
      const [k] = found;
      return answer(`**${k.title}**\n\n${k.content}`, {
        urgency: k.triage_hint || 'green',
        suggest: k.triage_hint === 'yellow',
        speech: k.content,
        kb_matches: [{ id: k.id, title: k.title }],
      });
    }
    if (found.length > 1) {
      return answer('Qaysi mavzu haqida so\'rayapsiz? Quyidan tanlang.', { choices: found.map((k) => k.title) });
    }

    if (wantsBooking) {
      return answer('Qaysi shifokor yoki tekshiruvga yozay?', {
        choices: ['Ginekologga yozing', 'Homiladorlik UZIga yozing', 'Qonning umumiy tahliliga yozing'],
      });
    }

    // Faqat muddat aytilgan: "14 haftalikman"
    if (statedOwnWeek(userMsg) && !kbWords(userMsg).some((w) => !/^\d/.test(w))) {
      return answer(`Homiladorlik muddatingizni ${week}-hafta deb belgiladim. Endi savolingizni bering.`);
    }

    return answer(
      `Aziz onajon, bu savolga shifokorlarimiz tasdiqlagan javobim hali yo'q, taxmin qilib aytmayman. Shifokor qabuliga yoziling yoki ${CLINIC_PHONE} ga qo'ng'iroq qiling.\n\nQon ketsa, suv ketsa, kuchli og'riq bo'lsa yoki bola qimirlamasa, kutmang: darhol 103 ga qo'ng'iroq qiling.`,
      { urgency: 'yellow', suggest: true, unanswered: true, speech: SPOKEN.unanswered }
    );
  },
};

async function emergencyReply(input, userMsg, week) {
  const alerted = await sendClinicEmergencyAlert({
    patientInfo: input.patient_info, gestationalWeek: week, userMsg,
  });
  // "Ogohlantirildi" faqat signal haqiqatan ketgan bo'lsa aytiladi.
  const status = alerted
    ? 'Klinikaga signal yuborildi, lekin javobini kutmang, o\'zingiz ham qo\'ng\'iroq qiling.'
    : 'Klinikaga avtomatik signal YUBORILMADI. Albatta o\'zingiz hozir qo\'ng\'iroq qiling!';
  return {
    reply: `🚨 **FAVQULODDA XAVF BELGISI!**\n\nAziz onajon, bu belgilar zudlik bilan shifokor ko'rigini talab qiladi. Yoting va **DARHOL** qo'ng'iroq qiling:\n\n🚑 **Tez tibbiy yordam:** 103\n📞 **Oqtosh Roddomi:** ${CLINIC_PHONE}\n\n${status}`,
    urgency: 'red',
    suggest_appointment: false,
    appointment_doctor_id: null,
    appointment_doctor: null,
    appointment_specialty: null,
    action_type: 'emergency_call',
    emergency_phone: CLINIC_PHONE.replace(/ /g, ''),
    staff_notified: alerted,
    speech: SPOKEN.emergency,
    saved_pregnancy_week: week,
  };
}

/**
 * Matn → xizmatlar va ularning shifokorlari. Qabul bu yerda YOZILMAYDI:
 * bemor xizmat, shifokor va vaqtni ekranda o'zi tasdiqlaydi.
 */
export function bookingOffer(text, catalog) {
  let options = matchBooking(text, catalog, 100);
  // "UZIga yozing" — turi aytilmagan: Aziza homiladorlar uchun, o'shandan boshlaydi
  const generalUzi = options.length > MAX_SERVICES && options.every((o) => fold(o.service.category) === 'uzi');
  if (generalUzi) options = matchBooking(`${text} homila`, catalog, 100);

  const services = new Map();
  for (const { service, doctor } of options) {
    const name = service.label || service.name;
    // Katalogda bir xizmat ikki xil yozilgan bo'lishi mumkin (GARMON / GORMONALNIE)
    const key = `${name.toLowerCase()}|${service.price}`;
    if (!services.has(key)) {
      const spec = NO_DOCTOR_LIST[fold(service.category)];
      services.set(key, {
        id: service.id,
        name,
        price: service.price,
        doctors: doctor ? [] : catalog.doctors
          .filter((d) => spec && String(d.specialty || '').toLowerCase() === spec)
          .map((d) => ({ id: d.id, name: [d.last_name, d.first_name].filter(Boolean).join(' ') })),
      });
    }
    const list = services.get(key).doctors;
    if (doctor && !list.some((d) => d.id === doctor.id)) list.push({ id: doctor.id, name: doctor.name });
  }
  return {
    services: [...services.values()],
    date: parseDate(text, todayInTashkent()),
    time: parseTime(text),
  };
}

function priceReply({ services }) {
  if (!services.length) {
    return `Bu xizmatni ro'yxatdan topolmadim. Aniq narxini qabulxonadan so'rang: ${CLINIC_PHONE}.`;
  }
  const price = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ' ');
  const shown = services.slice(0, 10).map((s) => `${s.name}: **${price(s.price)} so'm**`).join('\n');
  const more = services.length > 10 ? `\n\nYana ${services.length - 10} ta xizmat bor, nomini aniqroq ayting.` : '';
  return `Klinikamizdagi narxlar:\n\n${shown}${more}`;
}

export const MIDWIFE_AGENTS = [midwifeAgent];
