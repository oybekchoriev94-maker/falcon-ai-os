// ============================================================
// Aziza telefonda: bemor gapi (matn) → keyingi javob.
//
// LLM ISHLATILMAYDI. Har bir narx, vaqt va shifokor klinikaning o'z
// bazasidan olinadi, shuning uchun Aziza yo'q narsani aytib yubormaydi.
// Tushunmasa, bemor xodimni so'rasa yoki xavfli belgi aytsa — xodimga ulaydi.
// Tibbiy maslahat bermaydi.
//
//   step(state, input, env) → { state, say, next }
//     input: { event: 'start' | 'say' | 'silence', text }
//     next:  'listen' | 'xodim' | 'tamom'
//     env:   { catalog, phone, today, address, slots(doctorId, date, serviceId), book(form) }
// ============================================================
import { fold, matchBooking, parseDate } from './voice-booking.js';
import { DEPTS, examName, findExam } from './aziza-exams.js';
import { phoneFromTranscript } from './voice-register-rules.js';
import { numberToUz } from './announce-clips.js';
import { serviceLabel } from './service-label.js';
import { specialtyLabel } from './consultation-catalog.js';
import { checkMaternalRedFlag } from '../../ai/agents/midwife-agent.js';

const MAX_MISSES = 3; // shuncha marta ketma-ket tushunmasa — xodimga
const SEARCH_DAYS = 14;
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const WEEKDAYS = ['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'];

// Hammasi fold() dan o'tgan ko'rinishda: "qon" → "kon", "xodim" → "hodim"
const RE = {
  danger: /\bkon\w* (ket|ok|kelyap|tohtam)|hush(i|im|idan|siz)|nafas\w* (ol\w*m|kis|yetm)|bogil(ib|yap)|tutkanok|talvasa|(kokra\w*|yura\w*) (\w+ )?(ogri|sanch|kis)|falaj|suv(i|im|lari)? ket|kimirlama|zaharlan|avariya|(juda|kattik|kuchli|chidab) (\w+ )?ogri|ozimni oldir|tug(ruk\w* (boshlan|boshlandi|tutdi|vakti kel)|yapti|ib koy)|dard\w* (tut|boshlan)/,
  human: /operator|hodim|administrator|registrat|odam bilan|tirik odam|insonga|inson bilan/,
  // Tug'ruqqa yoki statsionarga yotish — navbat yoziladigan xizmat emas, xodim hal qiladi
  admit: /tugruk|tugish|tugmokchi|yotmokchi|yotkiz|yotib davola|\bpalata|sta(t)?sionar|stasionar/,
  doctor: /\b(doktor|doktir|dohtir|shifokor|vrach)\w*/,
  cancel: /bekor kil|kerak emas|kerakmas|fikrimdan kayt|adash/,
  price: /kancha|narh|\bpuli|tolov/,
  list: /(kanday|kaysi|nima) (\w+ )?(hizmat|tekshiruv|shifokor|doktor|vrach)\w* (\w+ )?bor(mi)?\b|nimalar bor|hizmatlar\w* (\w+ )?(bor\b|ayting)/,
  have: /\bbor(mi)?\b|kilasiz(lar)?mi|kilinadimi|kiladimi/,
  address: /kayerda|manzil|adres|joylash|kanday bor/,
  hours: /(ishla|ochik|ochil|yopil|dam ol)/,
  docs: /olib (bor|kel)|hujat|pasport|nima kerak/,
  who: /robot|kimsan|kimsiz|suniy/,
  bye: /rahmat|hayr|sog bol/,
};
const YES = new Set(['ha', 'hop', 'hup', 'togri', 'boladi', 'albata', 'mayli', 'tasdiklayman', 'da', 'hosh', 'shunday']);
const NO = new Set(['yok', 'yoq', 'notogri', 'emas', 'net']);

// Bemor kasalini aytadi, shifokorini emas. Faqat bir ma'noli so'zlar: tashxis taxmin qilinmaydi
const SAY_AS = [[/farzand\w* (kor|bol)|homilador bolol|bepusht|eko\b|ginekolog|reprodukt|produktolog/, 'reproduktolog'], [/jaroh|operatsiya|hirur/, 'xirurg'],
  // Telefonda noto'g'ri eshitilgan nomlar
  [/\b(y?urol|orolog)/, 'urolog'], [/\bterap[ie]/, 'terapevt']];

const isNo = (t) => t.split(' ').some((w) => NO.has(w));
const isYes = (t) => !isNo(t) && t.split(' ').some((w) => YES.has(w));

const NUMBERS = { bir: 1, iki: 2, uch: 3, tort: 4, besh: 5, olti: 6, yeti: 7, sakiz: 8, tokiz: 9, on: 10, yigirma: 20, otiz: 30, kirk: 40, elik: 50 };
/** "to'qqizu", "qirqqa", "yigirmaga" → son */
const numberWord = (w) => {
  if (w === undefined) return undefined;
  const base = w.replace(/(dagi|larda|larga|lar|dan|da|ga|ni)$/, '');
  const list = [w, base, base.replace(/y?u$/, ''), base.replace(/(?<=k)a$/, '')];
  const digits = list.find((x) => /^\d{1,2}$/.test(x));
  return digits !== undefined ? Number(digits) : NUMBERS[list.find((x) => x in NUMBERS)];
};

/** Aytilgan soat → daqiqa (yarim tundan). "uch yarimda", "15:00", "soat 3 da", "o'n birda". */
export function spokenTime(text) {
  const raw = fold(String(text || '').replace(/\d{1,2}[\s-]*(yanvar|fevral|mart|aprel|may|iyun|iyul|avgust|sentabr|oktabr|noyabr|dekabr)\S*/gi, ' ')
    .replace(/(\d)[.-](\d\d)\b/g, '$1:$2'));
  const clock = raw.match(/\b([01]?\d|2[0-3]):([0-5]\d)/);
  const day = (h, m) => (h > 23 || m > 59 ? null : (h >= 1 && h < 8 ? h + 12 : h) * 60 + m);
  if (clock) return day(+clock[1], +clock[2]);
  const w = raw.split(' ');
  const value = numberWord;
  for (let i = 0; i < w.length; i += 1) {
    let h = value(w[i]);
    if (h === undefined) continue;
    // "uch kundan keyin", "ikki kishi", "besh oylik" — soat emas
    if (/^(kun|hafta|oy|kishi|yosh|yil|marta|ta$|ming|yuz|nafar)/.test(w[i + 1] || '')) continue;
    // "bir narsa so'ramoqchiman" — bu soat bir emas
    if (w[i] === 'bir' && w[i - 1] !== 'soat' && w[i + 1] !== 'yarim' && w[i + 1] !== 'yarimda') continue;
    let j = i + 1;
    if (w[i] === 'on' && value(w[j]) < 10) { h += value(w[j]); j += 1; }
    if (/^yarim/.test(w[j] || '')) return day(h, 30);
    const m = value(w[j]);
    return day(h, m >= 10 && m < 60 ? m : 0);
  }
  return null;
}

/** "o'n beshinchi yanvar" → "15 yanvar": parseDate faqat raqamni taniydi */
export function spokenDate(text, today) {
  // "1-marta boraman" — 1-mart emas
  text = String(text || '').replace(/(\d+|\S*nchi)[\s-]*(marta|bor)\b\S*/gi, ' ');
  const w = fold(text).split(' ');
  const i = w.findIndex((x) => /inchi$|nchi$/.test(x));
  const last = i >= 0 ? NUMBERS[w[i].replace(/i?nchi$/, '')] ?? NUMBERS[w[i].replace(/nchi$/, '')] : undefined;
  if (last && w[i + 1]) {
    const tens = last < 10 && [10, 20, 30].includes(NUMBERS[w[i - 1]]) ? NUMBERS[w[i - 1]] : 0;
    return parseDate(`${tens + last} ${w[i + 1]}`, today);
  }
  const rel = w.findIndex((x) => /^kundan/.test(x));
  const n = rel > 0 ? Number(w[rel - 1]) || NUMBERS[w[rel - 1]] : 0;
  return n > 0 && n <= 60 ? addDays(today, n) : parseDate(text, today);
}

const spokenPart = (t) => {
  if (/kechk|kechkurun|kechasi/.test(t)) return [16 * 60, 24 * 60];
  if (/tushdan key|abeddan key|obeddan key|peshindan key/.test(t)) return [12 * 60, 24 * 60];
  if (/ertalab|tushgacha|tushdan oldin|abedgacha/.test(t)) return [0, 12 * 60];
  return null;
};

const minutes = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const clockWords = (min) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  const hour = numberToUz(h > 12 ? h - 12 : h);
  if (!m) return hour;
  return m === 30 ? `${hour} yarim` : `${hour} ${numberToUz(m)}`;
};
const dayPart = (min) => (min < 11 * 60 ? 'ertalab ' : min >= 13 * 60 ? 'tushdan keyin ' : '');
const sayTime = (hhmm) => `${dayPart(minutes(hhmm))}soat ${clockWords(minutes(hhmm))}da`;
const join = (list, or = 'va') => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} ${or} ${list.at(-1)}`);
const money = (n) => {
  const th = Math.floor(n / 1000);
  return `${th ? `${numberToUz(th).replace(/^bir yuz/, 'bir yuz')} ming ` : ''}${n % 1000 ? `${numberToUz(n % 1000)} ` : ''}so'm`;
};

const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export function sayDate(date, today) {
  if (date === today) return 'bugun';
  if (date === addDays(today, 1)) return 'ertaga';
  const d = new Date(`${date}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]} kuni, ${ordinal(d.getUTCDate())} ${MONTHS[d.getUTCMonth()]}`;
}
const ordinal = (n) => { const w = numberToUz(n); return w + (/[aeiou]$/.test(w) ? 'nchi' : 'inchi'); };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

const sayService = (name) => (examName(name) ? cap(examName(name)) : cap(serviceLabel(name).toLowerCase()
  .replace(/\s*[—–]\s*/g, ', ').replace(/\b1-qabul/, 'birinchi qabul').replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim()));

const NAME_NOISE = new Set(['men', 'meni', 'mening', 'ismim', 'ismi', 'familiyam', 'familiyasi', 'familya', 'familyam', 'ha', 'hop',
  'boladi', 'yozing', 'deb', 'nomiga', 'uni', 'bu', 'esa', 'va', 'iltimos', 'oti', 'otim', 'mana', 'yaxshi', 'yahshi', 'yozib', 'koying', 'ozim', 'ozimni']);

// Gapda shulardan biri bo'lsa — bu ism emas
const NOT_NAME = /^(soat|da|kun\w*|bugun\w*|ertaga\w*|indin\w*|\w*shanba\w*|juma(ga|da)?|yanvar|fevral|mart|aprel|iyun|iyul|avgust|sentabr|oktabr|noyabr|dekabr|kerak\w*|edi|edim|uchun|kabul\w*|yozil\w*|doktor\w*|shifokor\w*|vrach\w*|klinika\w*|nima\w*|kancha\w*|kayer\w*|otdi|yok|emas|togri|notogri|vakt\w*|telefon\w*|nomer\w*|rakam\w*|ertalab|tushdan|keyin|kutib|eshit\w*|alo|aytdim|aytaman)$/;
const SURNAME = /(ov|ova|ev|eva|yev|yeva|skiy|skaya|zoda|ogli|kizi)$/;

/** "Men Karimov Sherzod bo'laman" → "Karimov Sherzod"; ism bo'lmasa — null */
export function spokenName(text) {
  const list = String(text || '').replace(/[^\p{L}'’‘ʻʼ\s-]/gu, ' ').split(/\s+/).filter(Boolean)
    .filter((w) => { const f = fold(w); return f.length > 1 && !NAME_NOISE.has(f) && !/^bolaman|^ekan/.test(f); });
  if (list.length < 2 || list.length > 4) return null;
  if (list.some((w) => NOT_NAME.test(fold(w)) || NUMBERS[fold(w)])) return null;
  if (list.some((w) => w.length > 20)) return null;
  return list.map((w) => cap(w.toLowerCase())).join(' ');
}

const consultations = (catalog) => catalog.services.filter((s) => s.is_consultation
  && catalog.doctors.some((d) => String(d.specialty || '').toLowerCase() === String(s.specialty || '').toLowerCase()));

function specialtyList(catalog) {
  const keys = [...new Set(consultations(catalog).map((s) => String(s.specialty).toLowerCase()))];
  return join(keys.map((k) => specialtyLabel(k).replace(/\s*\(.*\)/, '').toLowerCase()), 'yoki');
}

/** Gapda aytilgan shifokor qabuli (kerak bo'lsa bir nechta variant) yoki tekshiruv. */
function findService(said, catalog, within = null) {
  const t = fold(said);
  const exam = findExam(said, catalog.services, within);
  // Shu yo'nalishda shifokor qabuli xizmati bo'lsa (masalan, fizioterapevt) — u ustun
  const visit = exam && !exam.list.length && catalog.services.some((v) => v.is_consultation && String(v.specialty || '').toLowerCase() === DEPTS[exam.dept].specialty);
  if (exam && !visit) return { visits: [], doctorId: null, other: exam.list, dept: exam.dept };
  const text = `${said} ${SAY_AS.filter(([re]) => re.test(t)).map(([, w]) => w).join(' ')}`;
  const found = matchBooking(text, catalog, 50);
  const visits = found.filter((o) => o.service.is_consultation);
  const unique = (list) => [...new Map(list.map((o) => [o.service.id, o.service])).values()];
  const named = [...new Set(visits.map((o) => o.doctor?.id))];
  const all = catalog.doctors.filter((d) => visits.some((o) => o.service.specialty?.toLowerCase() === String(d.specialty || '').toLowerCase()));
  return { visits: unique(visits), doctorId: named.length === 1 && all.length > 1 ? named[0] : null, other: [], dept: null };
}

const hasDoctor = (catalog, specialty) => catalog.doctors.some((d) => String(d.specialty || '').toLowerCase() === specialty);
const priced = (list) => list.map((v) => `${sayService(v.name)} ${money(v.price)}`).join('. ');

/** Klinikada nima bor — bazadagi xizmatlardan */
function serviceList(catalog) {
  const depts = Object.values(DEPTS).filter((d) => catalog.services.some((s) => !s.is_consultation && fold(s.category).startsWith(d.cat)));
  const names = depts.map((d) => (d.cat === 'laboratoriya' ? 'tahlillar' : d.label));
  return `Bizda ${specialtyList(catalog).replace(' yoki ', ', ')} qabuli${names.length ? `, ${join(names)}` : ''} bor. `;
}

function pickVariant(text, variants) {
  const t = fold(text);
  const by = (re) => variants.find((v) => re.test(fold(v.name)));
  if (/birinchi|ilk|yangi|1 kabul/.test(t)) return by(/\b1 kabul|birinchi/) || variants[0];
  if (/kayta|ikinchi|takror|oldin (bor|kel)/.test(t)) return by(/kayta/) || null;
  if (/korik|korig/.test(t)) return by(/korig/) || null;
  return null;
}

/** Shu kundagi hamma mos shifokorlarning bo'sh vaqtlari: [{ min, time, at, doctor_id }] */
async function freeSlots(s, date, env) {
  const doctors = env.catalog.doctors.filter((d) => (s.doctor_id ? d.id === s.doctor_id
    : String(d.specialty || '').toLowerCase() === s.specialty));
  const byTime = new Map();
  for (const d of doctors) {
    for (const x of await env.slots(d.id, date, s.service_id)) {
      if (x.available && !byTime.has(x.time)) byTime.set(x.time, { min: minutes(x.time), time: x.time, at: x.scheduled_at, doctor_id: d.id });
    }
  }
  return [...byTime.values()].sort((a, b) => a.min - b.min);
}

/** Bir-biriga yopishmagan 3 ta vaqt; `near` berilsa — unga eng yaqinlari */
function choose(slots, near) {
  if (near != null) return [...slots].sort((a, b) => Math.abs(a.min - near) - Math.abs(b.min - near)).slice(0, 2).sort((a, b) => a.min - b.min);
  const out = [];
  for (const x of slots) if (!out.length || x.min - out.at(-1).min >= 90) out.push(x);
  return out.slice(0, 3);
}

const saySlots = (list) => {
  let part = null; // "ertalab sakkizda, o'n yarimda va tushdan keyin ikkida"
  return join(list.map((x) => {
    const p = dayPart(x.min);
    const words = `${p !== part ? p : ''}${clockWords(x.min)}da`;
    part = p;
    return words;
  }));
};

async function offer(s, env, near = null) {
  let date = s.date;
  let slots = [];
  for (let i = 0; i <= SEARCH_DAYS; i += 1, date = addDays(date, 1)) {
    slots = await freeSlots(s, date, env);
    if (slots.length) break;
  }
  if (!slots.length) return null;
  const moved = date !== s.date ? `${cap(sayDate(s.date, env.today))} bo'sh vaqt yo'q. Eng yaqini ` : '';
  s.date = date;
  const inPart = s.part ? slots.filter((x) => x.min >= s.part[0] && x.min < s.part[1]) : slots;
  const list = choose(inPart.length ? inPart : slots, near);
  s.offered = list;
  const day = sayDate(date, env.today);
  return `${moved}${moved ? day : cap(day)} ${saySlots(list)} bo'sh joy bor. ${list.length > 1 ? 'Qaysi biri qulay?' : "Shu vaqt bo'ladimi?"}`;
}

/** Hali aytilmagan narsani so'raydi. */
async function ask(s, env) {
  if (!s.service_id) {
    if (s.dept && !s.variants) { s.step = 'exam'; return DEPTS[s.dept].ask; }
    if (s.variants) { s.step = 'variant'; return `Qaysi biri kerak: ${join(s.variants.map((v) => sayService(v.name).replace(/^[^,]+, /, '').toLowerCase()), 'yoki')}?`; }
    s.step = 'service';
    const exams = ['uzi', 'rentgen', 'lab'].filter((k) => hasDoctor(env.catalog, DEPTS[k].specialty)).map((k) => DEPTS[k].label);
    const list = exams.length ? `${specialtyList(env.catalog).replace(' yoki ', ', ')}, ${join(exams, 'yoki')}` : specialtyList(env.catalog);
    return `Qaysi shifokorga${exams.length ? ' yoki tekshiruvga' : ''} yozilmoqchisiz: ${list}?`;
  }
  if (!s.date) { s.step = 'date'; return 'Qaysi kunga yozay, bugunmi yoki ertagami?'; }
  if (!s.at) {
    s.step = 'time';
    const near = s.want ?? null;
    const slots = near != null ? await freeSlots(s, s.date, env) : [];
    const hit = slots.find((x) => x.min === near);
    if (hit) take(s, hit);
    else {
      s.want = null;
      const text = await offer(s, env, near);
      if (!text) return null;
      return near != null ? `Aynan soat ${clockWords(near)}ga joy yo'q. ${text}` : text;
    }
  }
  if (!s.name) { s.step = 'name'; return 'Familiya va ismingizni ayting.'; }
  if (!s.phone) { s.step = 'phone'; return "Telefon raqamingizni ayting, masalan: to'qson, bir yuz yigirma uch, qirq besh, oltmish yetti."; }
  s.step = 'confirm';
  const doc = env.catalog.doctors.find((d) => d.id === s.slot_doctor);
  return `Tekshirib olaylik. ${s.name}, ${sayDate(s.date, env.today)} ${sayTime(s.time)}. ${sayService(s.service_name)}, mutaxassis ${[doc?.last_name, doc?.first_name].filter(Boolean).join(' ')}. Narxi ${money(s.price)}. To'g'rimi?`;
}

function take(s, slot) { s.at = slot.at; s.time = slot.time; s.slot_doctor = slot.doctor_id; s.want = null; }
function clearSlot(s) { s.at = null; s.time = null; s.slot_doctor = null; s.offered = null; }

function setService(s, v, doctorId = null, specialty = v.specialty) {
  Object.assign(s, { service_id: v.id, service_name: v.name, price: v.price, specialty: String(specialty || '').toLowerCase(), doctor_id: doctorId, variants: null, dept: null, exam: v.is_consultation === false });
  clearSlot(s);
  return `${sayService(v.name)}, narxi ${money(v.price)}. `;
}

/** Yo'l-yo'lakay savollar. Javob bo'lsa qaytadi, suhbat to'xtagan joyidan davom etadi. */
function answerInfo(t, text, s, env) {
  if (RE.who.test(t)) return 'Men Oqtosh klinikasining raqamli yordamchisi Azizaman. ';
  if (RE.list.test(t)) return serviceList(env.catalog);
  if (RE.price.test(t)) {
    const { visits, other, dept } = findService(text, env.catalog, s.dept);
    const list = visits.length ? visits : other;
    if (list.length && list.length <= 3) return `${priced(list)}. `;
    if (!list.length && dept) {
      const all = env.catalog.services.filter((v) => !v.is_consultation && fold(v.category).startsWith(DEPTS[dept].cat)).map((v) => v.price);
      return `${cap(DEPTS[dept].label)} narxi ${money(Math.min(...all))}dan boshlanadi. `;
    }
    if (!list.length && s.price) return `${sayService(s.service_name)} ${money(s.price)}. `;
    return 'Qaysi xizmat narxini bilmoqchisiz, aniqroq ayting. ';
  }
  if (RE.address.test(t)) return env.address ? `Manzilimiz: ${env.address}. ` : "Manzilni xodimimiz aytib beradi. ";
  if (RE.docs.test(t)) return "Pasportingizni va oldingi tahlil natijalaringizni olib keling. ";
  if (RE.hours.test(t)) return 'Klinika kecha-yu kunduz ishlaydi. ';
  return '';
}

const out = (state, say, next = 'listen') => ({ state: { ...state, next }, say: say.replace(/\s+/g, ' ').trim(), next });
const toHuman = (s, why) => out({ ...s, reason: why }, why === 'xavf'
  ? "Bu xavfli holat bo'lishi mumkin. Darhol bir yuz uchga qo'ng'iroq qiling. Sizni hozir xodimimizga ulayman."
  : 'Hozir sizni xodimimizga ulayman.', 'xodim');

export async function step(prev, { event, text = '' }, env) {
  const s = { misses: 0, ...prev };
  s.phone ||= env.phone || null;
  if (event === 'start') {
    return out(s, `Men raqamli yordamchi Azizaman, suhbatimiz matni saqlanadi. ${await ask(s, env)}`);
  }

  const t = fold(text);
  if (event === 'silence' || !t) {
    s.misses += 1;
    if (s.step === 'more') return out({ ...s, done: true }, "Sog' bo'ling!", 'tamom');
    if (s.misses >= MAX_MISSES) return toHuman(s, 'jim');
    return out(s, `Sizni eshitmadim. ${await ask(s, env)}`);
  }
  if (RE.danger.test(t) || checkMaternalRedFlag(text)) return toHuman(s, 'xavf');
  if (RE.human.test(t)) return toHuman(s, 'soradi');
  if (RE.admit.test(t)) {
    return { ...toHuman(s, 'yotqizish'), say: "Tug'ruqqa va yotib davolanishga xodimimiz yozadi, hozir ulayman. Dard boshlangan bo'lsa, darhol bir yuz uchga qo'ng'iroq qiling." };
  }
  if (RE.cancel.test(t) && s.step !== 'more') return out({ ...s, done: true }, "Tushunarli, hech narsa yozmadim. Sog' bo'ling!", 'tamom');

  let lead = s.step === 'name' || s.step === 'phone' ? '' : answerInfo(t, text, s, env);
  const asked = !!lead;
  let understood = asked;

  if (s.step === 'more') {
    const { visits, other, dept } = findService(text, env.catalog);
    if ((visits.length || other.length || dept || RE.doctor.test(t)) && !asked && !isNo(t)) {
      // Yana bir yozuv: ism va telefon qoladi, qolgani boshidan
      for (const k of ['service_id', 'service_name', 'price', 'specialty', 'doctor_id', 'date', 'part', 'want', 'dept', 'variants', 'exam', 'also']) s[k] = null;
      clearSlot(s);
      s.step = 'service';
      if (!visits.length && !other.length && !dept) { lead = 'Albatta. '; understood = true; }
    } else if (asked) return out({ ...s, misses: 0 }, `${lead}Yana savolingiz bormi?`);
    else if (isNo(t) || RE.bye.test(t)) return out({ ...s, done: true }, "Arzimaydi. Sog' bo'ling!", 'tamom');
    else if (isYes(t)) return out(s, 'Marhamat, eshitaman.');
    else {
      s.misses += 1;
      return s.misses >= MAX_MISSES ? toHuman(s, 'tushunmadi') : out(s, "Kechirasiz, tushunmadim. Yana nima kerak, yoki yo'q deng.");
    }
  }

  // --- Qaysi shifokor yoki tekshiruv ---
  if (s.step === 'variant' && !asked) {
    const v = pickVariant(text, s.variants);
    if (v) { lead += setService(s, v, s.doctor_id); understood = true; }
  }
  if (!understood || (asked && !s.service_id)) {
    const picking = s.step !== 'name' && s.step !== 'phone' && (!s.service_id || ['confirm', 'date', 'time'].includes(s.step));
    const { visits, other, doctorId, dept } = picking ? findService(text, env.catalog, s.dept) : { visits: [], other: [] };
    const fresh = (list) => list.length && !list.some((v) => v.id === s.service_id) && !(asked && s.service_id);
    if (fresh(visits)) {
      understood = true;
      Object.assign(s, { dept: null });
      if (visits.length === 1) lead = setService(s, visits[0], doctorId);
      else {
        const v = pickVariant(text, visits);
        if (v) lead = setService(s, v, doctorId);
        else Object.assign(s, { variants: visits.slice(0, 3).map(({ id, name, price, specialty }) => ({ id, name, price, specialty })), service_id: null, doctor_id: doctorId });
      }
    } else if (dept && !(asked && s.service_id)) {
      const { specialty } = DEPTS[dept];
      if (!hasDoctor(env.catalog, specialty)) {
        // EKG, fizioterapiya: bazada shu yo'nalishda jadvalli mutaxassis yo'q
        const info = other.length && other.length <= 2 ? `${priced(other)}. ` : '';
        return { ...toHuman(s, 'boshqa-xizmat'), say: `${info}Bu xizmatga xodimimiz yozib qo'yadi, hozir ulayman.` };
      }
      if (other.length === 1) {
        if (other[0].id !== s.service_id) { lead = setService(s, other[0], null, specialty); }
        understood = true;
      } else if (s.step !== 'exam' && !s.service_id) {
        // "Rentgen bormi?" — bor, qaysi biri kerakligini so'raymiz
        s.dept = dept; understood = true;
        if (!asked && RE.have.test(t)) lead = 'Ha, bor. ';
      }
    }
  }

  // --- Kun va vaqt (ism/telefon bosqichida emas: raqamlar chalkashadi) ---
  // Ism so'ralganda "yo'q, soat o'nga yozing" desa — vaqt almashadi
  const fixesTime = s.step === 'name' && !spokenName(text) && /\bsoat\b|\bkun|bugun|ertaga|shanba|juma/.test(t);
  if ((s.step !== 'name' && s.step !== 'phone') || fixesTime) {
    const date = spokenDate(text, env.today);
    const part = spokenPart(t);
    const first = s.offered && /birinchi|ertarok|farki yok|bari bir|istalgan/.test(t) ? s.offered[0] : null;
    const time = ['variant', 'exam', 'service'].includes(s.step) && !/\bsoat\b/.test(t) ? null : spokenTime(text);
    if (date && date !== s.date) { s.date = date; clearSlot(s); understood = true; }
    else if (date) understood = true;
    if (part) { s.part = part; if (s.step === 'time' && time == null) { clearSlot(s); understood = true; } }
    if (first && !date) { take(s, first); understood = true; }
    else if (time != null && (s.step !== 'confirm' || minutes(s.time || '0:0') !== time)) { clearSlot(s); s.want = time; understood = true; }
    else if (s.step === 'time' && s.offered?.length === 1 && isYes(t)) { take(s, s.offered[0]); understood = true; }
    else if (s.step === 'time' && isNo(t) && !understood) { s.date = null; clearSlot(s); understood = true; }
  }

  if (s.step === 'name' && !understood) {
    const info = answerInfo(t, text, s, env);
    const name = info ? null : spokenName(text);
    if (name) { s.name = name; understood = true; lead = 'Rahmat. '; } else if (info) { lead = info; understood = true; }
  } else if (s.step === 'phone') {
    const digits = phoneFromTranscript(text);
    if (digits.length === 9) { s.phone = `+998${digits}`; understood = true; }
  } else if (s.step === 'confirm' && !understood) {
    if (isYes(t)) {
      const r = await env.book(s);
      if (r.ok) {
        const done = `Siz qabulga yozildingiz. ${cap(sayDate(s.date, env.today))} ${sayTime(s.time)} kutamiz.`;
        if (!s.also) return out({ ...s, step: 'more', booked: true, misses: 0 }, `${done} Yana savolingiz bormi?`);
        const next = { ...s, booked: true, misses: 0 };
        for (const k of ['service_id', 'service_name', 'price', 'specialty', 'doctor_id', 'date', 'part', 'want', 'exam', 'also']) next[k] = null;
        clearSlot(next);
        return out(next, `${done} Endi shifokor qabuli. ${await ask(next, env)}`);
      }
      if (!r.taken) return toHuman(s, 'yozilmadi');
      clearSlot(s); understood = true; lead = 'Kechirasiz, bu vaqt hozirgina band bo\'ldi. ';
    } else if (!isNo(t) && spokenName(text)?.split(' ').some((w) => SURNAME.test(fold(w)))) { s.name = spokenName(text); understood = true; }
    else if (/ism|familiya/.test(t)) { s.name = null; understood = true; }
    else if (/vakt|soat/.test(t)) { clearSlot(s); understood = true; }
    else if (/\bkun/.test(t)) { s.date = null; clearSlot(s); understood = true; }
    else if (isNo(t)) { s.misses += 1; return s.misses >= MAX_MISSES ? toHuman(s, 'tushunmadi') : out(s, "Nimani o'zgartiramiz: shifokornimi, kunnimi, vaqtnimi yoki ismni?"); }
  }

  // Tekshiruvga yozilayotib "shifokor qabuli ham kerak" desa — keyin so'raymiz
  if (s.exam && s.service_id && !s.also && RE.doctor.test(t) && /\bham\b|yana|kerak|kirmok/.test(t)) {
    s.also = true; understood = true;
    lead = `Shifokor qabulini ham shundan keyin yozamiz. ${lead}`;
  } else if (!understood && !s.service_id && RE.doctor.test(t) && !/bilma/.test(t)) understood = true;
  if (!understood && !s.service_id && /bilma|kaysi (doktor|shifokor|vrach)/.test(t)) return toHuman(s, 'yonalish');
  if (!understood) {
    s.misses += 1;
    if (s.misses >= MAX_MISSES) return toHuman(s, 'tushunmadi');
    lead = s.step === 'name' ? "Kechirasiz, to'liq eshitilmadi. " : 'Kechirasiz, tushunmadim. ';
  } else s.misses = 0;

  const question = await ask(s, env);
  if (!question) return toHuman(s, 'vaqt-yoq');
  return out(s, lead + question);
}
