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

// ============================================================
// TRANSKRIPTGA TAYANISH (jonli sinov: gapda ism/telefon yo'q bo'lsa ham model
// so'rovdagi NAMUNA qiymatlarni — "Alisher Berdiyev", "901234567" — qaytardi).
// Bemor ismi, telefon va tug'ilgan yil FAQAT nutqda haqiqatan aytilgan bo'lsa olinadi.
// ============================================================

const CYR = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k',
  л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 'ts',
  ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya', ў: 'o', қ: 'q', ғ: 'g', ҳ: 'h',
};

/** Kirill harflarini lotinga o'giradi (ruscha diktantda ism lotinda yozilgan bo'lsa ham solishtirish uchun) */
export function toLatin(s) {
  return String(s ?? '').toLowerCase().replace(/[а-яёўқғҳ]/g, (c) => CYR[c] ?? c);
}

function latinWords(s) {
  return flat(toLatin(s)).split(/[^a-z0-9]+/).filter(Boolean);
}

/**
 * Ismning faqat nutqda aytilgan so'zlarini qoldiradi. Hech biri aytilmagan bo'lsa — '' (to'qima).
 * "Alisher Berdiyev" gapda yo'q bo'lsa — bo'sh; "Dilnoza Rahimova" bor bo'lsa — o'zgarmaydi.
 */
export function nameSpoken(name, transcript) {
  const words = latinWords(transcript);
  // Kirill diktantda transliteratsiya farqi bor (Гульнора ~ Gulnora/Gulnara): 3 harfli prefiks yetarli
  const cyr = /[а-яёўқғҳ]/i.test(String(transcript ?? ''));
  const heard = (t) => t.length >= 3 && words.some((w) =>
    w === t || wordMatchesName(w, t) || (cyr && t.length >= 4 && w.length >= 4 && w.slice(0, 3) === t.slice(0, 3)));
  const kept = String(name ?? '').trim().split(/\s+/).filter((tok) => {
    const t = flat(toLatin(tok)).replace(/[^a-z0-9]/g, '');
    return t && heard(t);
  });
  return kept.join(' ');
}

const UZ_DIGIT_WORDS = {
  nol: 0, bir: 1, ikki: 2, uch: 3, "to'rt": 4, tort: 4, besh: 5, olti: 6, yetti: 7, sakkiz: 8,
  "to'qqiz": 9, toqqiz: 9, "o'n": 10, on: 10, yigirma: 20, "o'ttiz": 30, ottiz: 30, qirq: 40,
  ellik: 50, oltmish: 60, yetmish: 70, sakson: 80, "to'qson": 90, toqson: 90,
};
const PHONE_START = /^(9[0-9]|88|77|33)/;

/**
 * Transkriptdan telefonni QOIDA bilan topadi (model ishtirokisiz).
 * @returns {string} 9 raqam, yoki (operator kodi bilan boshlangan) to'liq bo'lmagan raqam, yoki ''
 */
export function phoneFromTranscript(transcript) {
  const text = String(transcript ?? '');
  const direct = text.match(/(?<!\d)(?:\+?998[\s-]?)?(9[0-9]|88|77|33)[\s-]?(\d{3})[\s-]?(\d{2})[\s-]?(\d{2})(?!\d)/);
  if (direct) return direct[1] + direct[2] + direct[3] + direct[4];

  const words = norm(text).split(/[^a-z0-9']+/).filter(Boolean);
  let digitStr = '';
  let i = 0;
  while (i < words.length) {
    const w = words[i];
    if (/^\d+$/.test(w)) { digitStr += w; i++; continue; }
    if (UZ_DIGIT_WORDS[w] !== undefined && UZ_DIGIT_WORDS[w] < 10 && words[i + 1] === 'yuz') {
      let h = UZ_DIGIT_WORDS[w] * 100;
      i += 2;
      if (i < words.length && UZ_DIGIT_WORDS[words[i]] >= 10) { h += UZ_DIGIT_WORDS[words[i]]; i++; }
      if (i < words.length && UZ_DIGIT_WORDS[words[i]] < 10) { h += UZ_DIGIT_WORDS[words[i]]; i++; }
      digitStr += String(h);
      continue;
    }
    if (w === 'yuz') {
      let h = 100;
      i++;
      if (i < words.length && UZ_DIGIT_WORDS[words[i]] >= 10) { h += UZ_DIGIT_WORDS[words[i]]; i++; }
      if (i < words.length && UZ_DIGIT_WORDS[words[i]] < 10) { h += UZ_DIGIT_WORDS[words[i]]; i++; }
      digitStr += String(h);
      continue;
    }
    if (UZ_DIGIT_WORDS[w] !== undefined && UZ_DIGIT_WORDS[w] >= 10) {
      let t = UZ_DIGIT_WORDS[w];
      i++;
      if (i < words.length && UZ_DIGIT_WORDS[words[i]] < 10) { t += UZ_DIGIT_WORDS[words[i]]; i++; }
      digitStr += String(t);
      continue;
    }
    if (UZ_DIGIT_WORDS[w] !== undefined) { digitStr += String(UZ_DIGIT_WORDS[w]); i++; continue; }
    if (digitStr.length >= 9) break;
    if (!PHONE_START.test(digitStr)) digitStr = '';
    i++;
  }
  const m = digitStr.match(/(9[0-9]{8}|88[0-9]{7}|77[0-9]{7}|33[0-9]{7})/);
  if (m) return m[0];
  if (digitStr.length >= 9 && PHONE_START.test(digitStr)) return digitStr.slice(-9);
  // To'liq bo'lmagan raqam jim yo'qolmasin (checkPhone ogohlantiradi) — lekin faqat operator kodi bilan boshlansa:
  // aks holda bosim/puls kabi raqamlar "telefon" bo'lib qolardi.
  if (digitStr.length >= 7 && PHONE_START.test(digitStr)) return digitStr;
  return '';
}

/**
 * Modelning telefoni transkriptda HAQIQATAN bormi. Raqamlar ketma-ket (bo'shliq/chiziqcha bilan) aytilgan
 * yoki so'z bilan aytilib qoida bilan bir xil o'qilgan bo'lsa — qabul qilinadi; aks holda '' (to'qima).
 */
export function phoneSpoken(llmPhone, transcript) {
  const p = String(llmPhone ?? '').replace(/\D/g, '').slice(-9);
  if (p.length !== 9) return '';
  const compact = String(transcript ?? '').replace(/(?<=\d)[\s.,-]+(?=\d)/g, '');
  if (compact.includes(p)) return p;
  return phoneFromTranscript(transcript) === p ? p : '';
}

/**
 * Nutqdan tug'ilgan yil/sanani oladi. Faqat aniq belgilar bilan (tug'ilgan so'zi yoki "... yil"):
 * doza/telefon/boshqa raqam yil deb olinmasin. To'liq sana (12.05.1992) aytilsa — kun aniqligi bilan.
 * @returns {{year:number, date:string, precise:boolean, certain:boolean}|null}  date — YYYY-MM-DD ("yil" bo'lsa YYYY-01-01);
 *   certain=false — "tug'ilgan" so'zisiz faqat "1992 yil" aytilgan (xodim tekshirsin)
 */
export function extractBirthDate(transcript, now = new Date()) {
  const t = norm(transcript);
  if (!t) return null;
  const thisYear = now.getFullYear();
  const okYear = (y) => y >= 1900 && y <= thisYear;

  const full = t.match(/(?<![\d.])(\d{1,2})[./-](\d{1,2})[./-]((?:19|20)\d{2})(?![\d])/);
  if (full) {
    const d = Number(full[1]), m = Number(full[2]), y = Number(full[3]);
    if (okYear(y) && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const dt = new Date(Date.UTC(y, m - 1, d));
      if (dt.getUTCMonth() === m - 1 && dt <= now) {
        return { year: y, date: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, precise: true, certain: true };
      }
    }
  }

  const KEY = /tug'?ilgan|tug'?ilish|tugilgan|рожд|родил|г\.\s?р/;
  const cands = [];
  const re = /(?<![\d.,])((?:19|20)\d{2})(?![\d.,]\d)(?!\d)/g;
  let m;
  while ((m = re.exec(t))) {
    const y = Number(m[1]);
    if (!okYear(y)) continue;
    const before = t.slice(Math.max(0, m.index - 45), m.index);
    const after = t.slice(m.index + 4, m.index + 4 + 30);
    const hasKey = KEY.test(before) || KEY.test(after);
    const hasYil = /^\s*-?\s*(yil|yilda|yilgi|y\b|год|года|г\.)/.test(after);
    // "2 kundan beri" kabi qisqa sonlar bu yerga tushmaydi (4 xonali); doza ("1000 mg") — na kalit, na "yil"
    if (hasKey || hasYil) cands.push({ y, hasKey });
  }
  if (!cands.length) return null;
  const pick = cands.find((c) => c.hasKey) || (cands.length === 1 ? cands[0] : null);
  if (!pick) return null;
  return { year: pick.y, date: `${pick.y}-01-01`, precise: false, certain: pick.hasKey };
}
