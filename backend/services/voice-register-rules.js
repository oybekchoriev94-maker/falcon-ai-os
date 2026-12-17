// ============================================================
// Ovozli qabul (reception/voice-register) uchun QOIDALAR.
//
// NEGA: jonli sinovda model/zaxira qoidalar quyidagi xatolarni qildi:
//  - "95 321 72" (STT "nol nol" ni tashlab yuborgan) 7 raqamli telefon sifatida qabul qilindi;
//  - aytilmagan tuman ("Termiz shahri") to'qildi;
//  - bemorning familiyasi (Qurbonova) shifokor familiyasi (Qurbonov) deb olindi;
//  - maydonga "bo'sh" so'zi matn sifatida yozildi;
//  - bir shifokor ikki yo'nalishda takror chiqdi va noaniq familiyada tasodifiy biri tanlandi.
// Tibbiy/ma'muriy yozuvda to'qilgan qiymatdan ko'ra BO'SH maydon yaxshi: xodim o'zi to'ldiradi.
// ============================================================

const APOS = /[’‘`ʻʼ´ʹ′]/g;

/** Kichik harf, bitta turdagi apostrof */
export function norm(s) {
  return String(s ?? '').toLowerCase().replace(APOS, "'").replace(/\s+/g, ' ').trim();
}

/** Undov belgisiz qiyosiy shakl: o', g' va apostroflar olib tashlanadi */
function flat(s) {
  return norm(s).replace(/'/g, '');
}

const EMPTY_WORDS = new Set([
  "bo'sh", 'bosh', "yo'q", 'yoq', 'null', 'none', 'undefined', 'n/a', '-', '—', '–',
  "aytilmagan", "mavjud emas", "noma'lum", 'nomalum', "ko'rsatilmagan",
]);

/** "bo'sh", "yo'q", "null" kabi to'ldiruvchi so'zlarni bo'sh qatorga aylantiradi */
export function cleanText(v) {
  const s = String(v ?? '').trim();
  return EMPTY_WORDS.has(norm(s)) ? '' : s;
}

const PHONE_RE = /^(9[0-9]|88|77|33)[0-9]{7}$/;

/**
 * Telefonni tekshiradi. Faqat 9 raqamli, O'zbekiston operator kodi bilan boshlangan raqam o'tadi.
 * Qisqa/noto'g'ri raqam rad etiladi (xodim qaytadan so'raydi), xom raqam `raw` da qoladi.
 * @returns {{phone:string, warning:string|null, raw:string}}
 */
export function checkPhone(input) {
  const raw = String(input ?? '').replace(/\D/g, '');
  if (!raw) return { phone: '', warning: null, raw: '' };
  let d = raw;
  if (d.length > 9) d = d.slice(-9); // 998901234567 yoki 0901234567
  if (PHONE_RE.test(d) && raw.length >= 9) return { phone: d, warning: null, raw };
  return {
    phone: '',
    raw,
    warning: `Telefon raqami to'liq eshitilmadi (${raw.length} ta raqam: ${raw}). Qaytadan so'rang.`,
  };
}

/** Tuman matnda HAQIQATAN aytilganini tekshiradi ("Denov tumani" -> "denov" transkriptda bormi) */
export function districtSpoken(district, transcript) {
  const d = String(district ?? '').trim();
  if (!d) return '';
  const stem = flat(d).split(' ')[0];
  if (stem.length < 3) return '';
  const words = flat(transcript).split(/[^a-z0-9а-яё]+/).filter(Boolean);
  return words.some((w) => w.startsWith(stem)) ? d : '';
}

function lev1(a, b) {
  // Levenshtein masofasi <= 1 (ulanish: tursunpolatov ~ tursunpulatov)
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (a.length < b.length) j++;
    else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/** So'z ismga mos keladimi: prefiks ("qurbonovga") yoki bitta harf farqi ("tursunpolatov") */
function wordMatchesName(word, name) {
  if (name.length < 3 || word.length < 3) return false;
  if (word.startsWith(name)) return true;
  if (name.length < 6) return false;
  return lev1(word.slice(0, name.length), name) || lev1(word.slice(0, name.length + 1), name);
}

/** Bir odamning bir nechta qatori (turli yo'nalish) bitta shaxsga birlashtiriladi */
export function dedupeDoctors(docs) {
  const people = [];
  const byKey = new Map();
  for (const d of docs) {
    const key = `${flat(d.first_name)}|${flat(d.last_name)}`;
    let p = byKey.get(key);
    if (!p) {
      p = { ...d, specialties: [], rows: [] };
      byKey.set(key, p);
      people.push(p);
    }
    p.rows.push(d);
    const sp = d.specialty || d.specialization;
    if (sp && !p.specialties.includes(sp)) p.specialties.push(sp);
  }
  return people;
}

/**
 * Shifokorni nutqdagi ISMIDAN topadi. Bemorning o'z ismi/familiyasi qidiruvdan chiqarib tashlanadi
 * (bemor "Qurbonova" va shifokor "Qurbonov" adashmasin).
 * @returns {{doctor:object|null, candidates:object[], ambiguous:boolean}}
 */
export function matchDoctorByName(people, transcript, patientName = '') {
  const own = new Set(flat(patientName).split(' ').filter((w) => w.length >= 3));
  const words = flat(transcript).split(/[^a-z0-9а-яё]+/).filter((w) => w.length >= 3)
    .filter((w) => ![...own].some((o) => w === o || w.startsWith(o) || o.startsWith(w)));
  const scored = [];
  for (const p of people) {
    const fn = flat(p.first_name), ln = flat(p.last_name);
    const f = fn && words.some((w) => wordMatchesName(w, fn));
    const l = ln && words.some((w) => wordMatchesName(w, ln));
    const score = (f ? 1 : 0) + (l ? 1 : 0);
    if (score > 0) scored.push({ p, score, l: !!l });
  }
  if (!scored.length) return { doctor: null, candidates: [], ambiguous: false };
  const best = Math.max(...scored.map((s) => s.score));
  const top = scored.filter((s) => s.score === best).map((s) => s.p);
  if (top.length === 1) return { doctor: top[0], candidates: top, ambiguous: false };
  return { doctor: null, candidates: top, ambiguous: true };
}

const SPECIALTY_WORDS = [
  [/uzi|ultratovush|ультразвук/, ['uzi']],
  [/ginekolog|reproduktolog|akusher|гинеколог/, ['reproduktolog', 'ginekolog', 'akusher']],
  [/urolog|уролог/, ['urolog']],
  [/xirurg|jarroh|хирург/, ['xirurg']],
  [/tahlil|laboratoriya|laborant/, ['laborant']],
];

/**
 * Faqat yo'nalish aytilsa: shu yo'nalishda BITTA shifokor bo'lsa tanlanadi, ko'p bo'lsa — nomzodlar
 * ro'yxati qaytadi (tasodifiy birinchisi tanlanmaydi).
 */
export function matchDoctorBySpecialty(people, transcript) {
  const t = norm(transcript);
  for (const [re, keys] of SPECIALTY_WORDS) {
    if (!re.test(t)) continue;
    const found = people.filter((p) => p.specialties.some((s) => keys.some((k) => norm(s).includes(k))));
    if (found.length === 1) return { doctor: found[0], candidates: found, ambiguous: false };
    if (found.length > 1) return { doctor: null, candidates: found, ambiguous: true };
  }
  return { doctor: null, candidates: [], ambiguous: false };
}

/** Yakuniy tanlov: avval ism, keyin yo'nalish. LLM tanlovi faqat ism nutqda borligi tasdiqlansa qabul qilinadi. */
export function pickDoctor(people, transcript, patientName, llmPerson = null) {
  const byName = matchDoctorByName(people, transcript, patientName);
  if (byName.doctor || byName.ambiguous) return byName;
  const bySpec = matchDoctorBySpecialty(people, transcript);
  if (bySpec.doctor || bySpec.ambiguous) return bySpec;
  // LLM tanlagan shifokor nutqdagi ism bilan tasdiqlanmagan — taxmin, qabul qilinmaydi.
  void llmPerson;
  return { doctor: null, candidates: [], ambiguous: false };
}

/** Takroriy shifokor qatorlari ichidan nutqdagi yo'nalishga mosini (yoki birinchisini) tanlaydi */
export function rowForSpecialty(person, transcript) {
  if (!person?.rows?.length) return person;
  const t = norm(transcript);
  for (const [re, keys] of SPECIALTY_WORDS) {
    if (!re.test(t)) continue;
    const row = person.rows.find((r) => keys.some((k) => norm(r.specialty || r.specialization).includes(k)));
    if (row) return row;
  }
  return person.rows[0];
}
