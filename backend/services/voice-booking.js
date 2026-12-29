// ============================================================
// Ovozli qabul — kiosk va Telegram mini app uchun YAGONA MANBA.
//
// Bemor gapiradi → STT (tinyasr) → matndan shifokor / xizmat / sana /
// vaqt topiladi. LLM ishlatilmaydi: faqat klinikaning o'z ro'yxati bilan
// solishtiriladi, ya'ni yo'q xizmat "o'ylab topilmaydi".
//
// Bu yerda HECH QACHON qabul yozilmaydi — faqat takliflar qaytadi,
// bemor ekranda tanlab, o'zi tasdiqlaydi. Audio saqlanmaydi.
// ============================================================

import { serviceLabel } from './service-label.js';

const CYR = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i',
  й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't',
  у: 'u', ф: 'f', х: 'x', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '',
  э: 'e', ю: 'yu', я: 'ya', ў: 'o', қ: 'q', ғ: 'g', ҳ: 'h',
};

/**
 * So'zlarni solishtirishga qulay ko'rinishga keltiradi. STT "Qurbonov"ni
 * "kurbonov", "xirurg"ni "hirurg" deb yozishi mumkin — ikkala tomon ham
 * bir xil qoidadan o'tgani uchun bu farqlar yo'qoladi.
 */
export function fold(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[а-яёўқғҳ]/g, (c) => CYR[c] ?? c)
    .replace(/['’‘ʻʼ`´]/g, '')
    .replace(/q/g, 'k')
    .replace(/x/g, 'h')
    .replace(/[^a-z0-9:]+/g, ' ')
    .replace(/([a-z])\1+/g, '$1')
    .trim();
}

const words = (text) => fold(text).split(' ').filter(Boolean);
const stems = (list) => list.map(fold);

// Aytilgan so'z → shifokor yo'nalishi. Tartib muhim emas, hammasi tekshiriladi.
const SPECIALTIES = [
  { say: ['urolog'], keys: ['urolog'] },
  { say: ['ginekolog'], keys: ['ginekolog', 'reproduktolog'] },
  { say: ['reproduktolog', 'bepushtlik'], keys: ['reproduktolog'] },
  { say: ['xirurg', 'hirurg', 'jarroh'], keys: ['xirurg'] },
  { say: ['terapevt'], keys: ['terapevt', 'therapy'] },
  { say: ['uzi', 'uze', 'узи'], keys: ['uzi'], category: 'uzi' },
  { say: ['rentgen', 'rengen', 'rintgen'], keys: ['rentgen'], category: 'rentgen' },
  { say: ['tahlil', 'analiz', 'laborator', 'laborant'], keys: ['laborant'], category: 'laboratoriya' },
  { say: ['fizio'], keys: ['fizioterapevt'], category: 'fizioterapiya' },
  { say: ['ekg', 'kardiogram', 'elektrokardio'], keys: ['ekg'], category: 'ekg' },
].map((s) => ({ ...s, say: stems(s.say) }));

// Bemor aytadigan o'zbekcha so'z → katalogdagi (ko'pincha ruscha) nom.
const SYNONYMS = [
  [['buyrak', 'почк'], ['pochek', 'pochk', 'buyrak']],
  [['qorin', 'живот', 'брюшн'], ['bryushn', 'korin']],
  [['homila', 'homilador', 'beremen', 'skrining'], ['beremen', 'homila']],
  [['bachadon', 'tuxumdon', 'chanoq'], ['taz', 'matk', 'yaichnik']],
  [['qalqonsimon', 'buqoq', 'щитовид'], ['shitovidn', 'shchitovid']],
  [['kokrak', 'молочн'], ['molochn', 'kokrak']],
  [['qand', 'shakar', 'сахар'], ['sahar']],
  [['jigar', 'печен'], ['bryushn', 'jigar']],
  [['opka', 'легк'], ['kokrak kafasi', 'kokrak']],
].map(([say, find]) => [stems(say), stems(find)]);

// Xizmat tanlashga yordam bermaydigan so'zlar.
const STOP = new Set(stems([
  'men', 'menga', 'meni', 'uchun', 'kerak', 'edi', 'qabul', 'qabuliga', 'qabulga',
  'yozilmoqchi', 'yozilmoqchiman', 'yozing', 'yozib', 'qoying', 'qilmoqchiman',
  'doktor', 'shifokor', 'vrach', 'soat', 'kuni', 'bilan', 'iltimos', 'assalomu',
  'alaykum', 'salom', 'istayman', 'xohlayman', 'tekshiruv', 'tekshirtirmoqchiman',
  'bugun', 'ertaga', 'indinga', 'yarim', 'к', 'на', 'хочу', 'мне', 'запись', 'записаться', 'врач',
]));

const hits = (word, stem) =>
  stem.length >= 3 && (word.startsWith(stem) || (word.length >= 4 && stem.startsWith(word)));

// "qonning" = "qon" (qo'shimcha), "boshlig'i" ≠ "bosh" (boshqa so'z).
// fold() qo'sh harflarni yig'adi ("qonning" → "koning"), shuning uchun
// qo'shimcha o'zakka ulab, o'sha qoidadan o'tkazib solishtiriladi.
const SUFFIXES = ['', 'ning', 'ni', 'ga', 'da', 'si', 'i'];
const sameWord = (word, stem) => SUFFIXES.some((x) => word === fold(stem + x));

const MONTHS = stems(['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr']);
// Yakshanba = 0 (Date.getUTCDay bilan bir xil). Uzunroq nomlar oldin tekshiriladi.
const WEEKDAYS = [
  [1, ['dushanba', 'понедельник']], [2, ['seshanba', 'вторник']],
  [3, ['chorshanba', 'сред']], [4, ['payshanba', 'четверг']],
  [6, ['shanba', 'суббот']], [5, ['juma', 'пятниц']], [0, ['yakshanba', 'воскресен']],
].map(([d, s]) => [d, stems(s)]);

/** Toshkent bo'yicha bugungi sana "YYYY-MM-DD" (konteyner UTC da ishlaydi). */
export function todayInTashkent(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(now);
}

const addDays = (day, n) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export function parseDate(text, today) {
  const w = words(text);
  const has = (...list) => w.some((x) => stems(list).some((s) => x.startsWith(s)));
  if (has('послезавтра', 'indin')) return addDays(today, 2);
  if (has('ertaga', 'завтра')) return addDays(today, 1);
  if (has('bugun', 'сегодня')) return today;

  for (let i = 1; i < w.length; i += 1) {
    const month = MONTHS.findIndex((m) => w[i].startsWith(m));
    const day = Number(w[i - 1]);
    if (month >= 0 && day >= 1 && day <= 31) {
      const mm = String(month + 1).padStart(2, '0');
      const dd = String(day).padStart(2, '0');
      const year = Number(today.slice(0, 4));
      const candidate = `${year}-${mm}-${dd}`;
      return candidate < today ? `${year + 1}-${mm}-${dd}` : candidate;
    }
  }

  for (const [weekday, names] of WEEKDAYS) {
    if (w.some((x) => names.some((n) => x.startsWith(n)))) {
      const current = new Date(`${today}T00:00:00Z`).getUTCDay();
      return addDays(today, (weekday - current + 7) % 7);
    }
  }
  return null;
}

export function parseTime(text) {
  const t = fold(text);
  const clock = t.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  const said = clock || t.match(/\bsoat (\d{1,2})(?: (yarim|[0-5]\d\b))?/);
  if (!said) return null;
  let hour = Number(said[1]);
  if (hour > 23) return null;
  // Klinika kunduzi ishlaydi: "soat uchda" — tushdan keyin.
  if (hour >= 1 && hour < 8) hour += 12;
  const minute = said[2] === 'yarim' ? 30 : Number(said[2] || 0);
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

const categoryOf = (s) => fold(s.category);
const doctorName = (d) => [d.last_name, d.first_name].filter(Boolean).join(' ').trim();

/**
 * @param {string} text  STT matni
 * @param {{doctors: Array, services: Array}} catalog
 * @param {number} [limit]
 * @returns {Array<{service: object, doctor: object|null}>} ko'pi bilan `limit` ta taklif
 */
export function matchBooking(text, { doctors, services }, limit = 6) {
  const all = words(text);
  if (!all.length) return [];

  const said = SPECIALTIES.filter((s) => all.some((w) => s.say.some((k) => w.startsWith(k))));
  const specKeys = new Set(said.flatMap((s) => s.keys));
  const byName = doctors.filter((d) =>
    [d.last_name, d.first_name]
      .map(fold)
      .some((n) => n.length >= 4 && all.some((w) => w.startsWith(n)))
  );
  // Familiyadoshlar: "Qurbonovga rentgen" — rentgenolog Qurbonov, boshqasi emas.
  const sameSpec = byName.filter((d) => specKeys.has(String(d.specialty || '').toLowerCase()));
  const named = sameSpec.length ? sameSpec : byName;
  const categories = said.map((s) => s.category && fold(s.category)).filter(Boolean);

  // Xizmat nomidagi so'zlar bo'yicha moslik
  const nameWords = new Set(named.flatMap((d) => [fold(d.first_name), fold(d.last_name)]));
  const content = all.filter(
    (w) =>
      !/^\d/.test(w) &&
      !STOP.has(w) &&
      ![...nameWords].some((n) => n && w.startsWith(n)) &&
      !SPECIALTIES.some((s) => s.say.some((k) => w.startsWith(k)))
  );
  const terms = content.map((w) => {
    const extra = SYNONYMS.filter(([say]) => say.some((k) => w.startsWith(k))).flatMap(([, f]) => f);
    return [w, ...extra];
  });

  const pool = categories.length
    ? services.filter((s) => categories.some((c) => categoryOf(s).startsWith(c)))
    : services;
  const scored = pool
    .map((s) => {
      const nw = words(`${s.name} ${s.label || ''}`);
      // To'liq so'z qisman moslikdan ustun: "bosh" ≠ "bo'shlig'i".
      const score = terms.reduce((sum, alts) => {
        if (alts.some((a) => nw.some((x) => sameWord(x, a)))) return sum + 2;
        return sum + (alts.some((a) => nw.some((x) => hits(x, a))) ? 1 : 0);
      }, 0);
      return { s, score };
    })
    .filter((x) => x.score > 0 && !x.s.is_consultation);
  const best = Math.max(0, ...scored.map((x) => x.score));
  let found = scored
    .filter((x) => x.score === best)
    .map((x) => x.s)
    .sort((a, b) => a.name.length - b.name.length);

  // Aniq tekshiruv aytilmagan bo'lsa: shifokor qabuli, keyin bo'lim ro'yxati
  if (!found.length) {
    const wanted = named.length
      ? new Set(named.map((d) => String(d.specialty || '').toLowerCase()))
      : specKeys;
    found = services.filter((s) => s.is_consultation && wanted.has(String(s.specialty || '').toLowerCase()));
  }
  if (!found.length && categories.length) found = pool;

  const options = [];
  for (const service of found) {
    const spec = String(service.specialty || '').toLowerCase();
    const who = service.is_consultation
      ? (named.length ? named : doctors).filter((d) => String(d.specialty || '').toLowerCase() === spec)
      : named;
    if (who.length) who.forEach((d) => options.push({ service, doctor: d }));
    else if (!service.is_consultation) options.push({ service, doctor: null });
  }

  return options.slice(0, limit).map(({ service, doctor }) => ({
    service,
    doctor: doctor ? { id: doctor.id, name: doctorName(doctor), specialty: doctor.specialty } : null,
  }));
}

export const MAX_AUDIO_BYTES = 3 * 1024 * 1024; // ~1 daqiqalik yozuv yetarli

export function decodeAudio(dataUrl) {
  const raw = String(dataUrl || '');
  const mime = (raw.match(/^data:([^;,]+)/i)?.[1] || '').toLowerCase();
  const buffer = Buffer.from(raw.replace(/^data:[^,]*,/, ''), 'base64');
  const ext = /mp4|m4a|aac/.test(mime) ? 'm4a' : /ogg/.test(mime) ? 'ogg' : /wav/.test(mime) ? 'wav' : 'webm';
  return { buffer, filename: `booking.${ext}` };
}

/** Klinikaning faol xizmatlari va shifokorlari (matchBooking uchun). */
export async function loadCatalog(pool, tenantId) {
  const services = (await pool.query(
    `SELECT id, name, category, specialty, price::float8 AS price, duration_min,
            COALESCE(is_consultation, false) AS is_consultation
       FROM services_catalog
      WHERE tenant_id = $1 AND active = TRUE`,
    [tenantId]
  )).rows.map((s) => ({ ...s, label: serviceLabel(s.name) }));
  const doctors = (await pool.query(
    `SELECT id, first_name, last_name, specialization AS specialty
       FROM doctors
      WHERE tenant_id = $1 AND (status IS NULL OR status = 'Faol')
      ORDER BY last_name, first_name`,
    [tenantId]
  )).rows;
  return { services, doctors };
}

/**
 * Ovoz (yoki matn) → takliflar.
 *
 * `transcribe` tashqaridan beriladi — testda STT kerak bo'lmaydi.
 * @returns {Promise<{status: number, body: object}>}
 */
export async function recognizeBooking(pool, tenantId, input, transcribe) {
  const { audio_base64: audio, text: typed, language = 'uz' } = input || {};
  let text = String(typed || '').trim().slice(0, 500);

  if (audio) {
    const { buffer, filename } = decodeAudio(audio);
    if (!buffer.length) return { status: 400, body: { success: false, error: "Ovoz bo'sh" } };
    if (buffer.length > MAX_AUDIO_BYTES) {
      return { status: 413, body: { success: false, error: 'Yozuv juda uzun' } };
    }
    const stt = await transcribe(buffer, filename, { language });
    if (stt.error && !stt.text) {
      console.warn(`[VOICE BOOKING] STT xatosi: ${stt.error}`);
      return { status: 503, body: { success: false, error: 'Ovozni tanib bo\'lmadi, tugmalar orqali tanlang' } };
    }
    text = String(stt.text || '').trim();
  }

  if (!text) return { status: 422, body: { success: false, error: 'Ovoz eshitilmadi, qayta ayting' } };

  const { services, doctors } = await loadCatalog(pool, tenantId);

  return {
    status: 200,
    body: {
      success: true,
      text,
      options: matchBooking(text, { doctors, services }),
      date: parseDate(text, todayInTashkent()),
      time: parseTime(text),
    },
  };
}
