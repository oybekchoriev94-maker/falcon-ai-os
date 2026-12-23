// ============================================================
// Diktantdan ANIQ qiymatlarni (qon bosimi, hayz sanasi, homiladorlik haftasi)
// QOIDA bilan ajratish. Matn avval `normalizeUzbekNumbers` dan o'tgan bo'lishi kerak.
//
// NEGA: lokal 7B model "bir yuz oltmish ga yuz" ni 195/85 deb, "20 oktyabr" ni
// 2026-10-30 deb yozdi. Tibbiy kartada bunday xato xavfli, shuning uchun bu
// qiymatlarni model emas, kod aniqlaydi. Topilmasa — null (model qiymati ishonchsiz).
// ============================================================

const MONTHS = {
  yanvar: 1, yanv: 1, fevral: 2, fevr: 2, mart: 3, aprel: 4, may: 5, iyun: 6, iyul: 7,
  avgust: 8, sentyabr: 9, sentabr: 9, oktyabr: 10, oktabr: 10, noyabr: 11, dekabr: 12,
  января: 1, февраля: 2, марта: 3, апреля: 4, мая: 5, июня: 6, июля: 7,
  августа: 8, сентября: 9, октября: 10, ноября: 11, декабря: 12,
};
const MONTH_RE = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|');

/** Qon bosimi: "bosim 128/80", "bosim 160 ga 100" -> "160/100". Mantiqsiz qiymat -> null */
export function extractBP(text) {
  const t = String(text || '').toLowerCase();
  const re = /(?:bosim\w*|davleni\w*|давлен\w*|\bад\b|\bad\b|\baqb\b|\bqb\b)[^\d]{0,25}(\d{2,3})\s*(?:\/|ga|дo|на|\\|-|:|,)?\s*(\d{2,3})/g;
  let m;
  while ((m = re.exec(t))) {
    const s = Number(m[1]), d = Number(m[2]);
    if (s >= 60 && s <= 260 && d >= 30 && d <= 160 && s > d) return `${s}/${d}`;
  }
  return null;
}

/** Oxirgi hayz sanasi (LMP) -> "YYYY-MM-DD". Kelajakdagi sana bo'lsa o'tgan yilga olinadi. */
export function extractLMP(text, today = new Date()) {
  const t = String(text || '').toLowerCase();
  const kw = /(?:hayz|lmp|менструац|месячн)\w*/g;
  const dmy = new RegExp(`(\\d{1,2})\\s*[-\\s]?(?:${MONTH_RE})`);
  let k;
  while ((k = kw.exec(t))) {
    const seg = t.slice(k.index, k.index + 60);
    let day, month, year = null;
    let m = seg.match(new RegExp(`(\\d{1,2})\\s*[-\\s]?(${MONTH_RE})(?:\\s+(\\d{4}))?`));
    if (m) { day = +m[1]; month = MONTHS[m[2]]; year = m[3] ? +m[3] : null; }
    else if ((m = seg.match(/(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?/))) {
      day = +m[1]; month = +m[2]; year = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : null;
    } else continue;
    if (!(month >= 1 && month <= 12 && day >= 1 && day <= 31)) continue;
    let y = year ?? today.getFullYear();
    let d = new Date(Date.UTC(y, month - 1, day));
    if (d.getUTCMonth() !== month - 1) continue; // 31 noyabr kabi mavjud bo'lmagan sana
    if (year === null && d > today) d = new Date(Date.UTC(y - 1, month - 1, day));
    if (d > today) continue;
    return d.toISOString().slice(0, 10);
  }
  return null;
}

/** Homiladorlik muddati (hafta): "homiladorlik 12 hafta", "34 haftalik homilador" -> 12 / 34 */
export function extractGestWeeks(text) {
  const t = String(text || '').toLowerCase();
  const pats = [
    /(?:homilador|беремен|muddat|gestats)\w*[^\d.]{0,25}(\d{1,2})\s*(?:-\s*)?(?:hafta|haftalik|нед)/,
    /(\d{1,2})\s*(?:-\s*)?(?:haftalik|hafta)[^.]{0,20}(?:homilador|беремен)/,
  ];
  for (const re of pats) {
    const m = t.match(re);
    if (m) { const w = +m[1]; if (w >= 1 && w <= 42) return w; }
  }
  return null;
}

/**
 * Model natijasiga qoida natijasini qo'llaydi: topilsa — qoida qiymati;
 * topilmasa va model qiymat yozgan bo'lsa — to'qilgan deb bo'shatiladi.
 * @returns {{fields:object, verified:string[], cleared:string[]}}
 */
export function applyExact(modelFields, normalizedText, today = new Date()) {
  const out = { ...modelFields };
  const found = {
    bp: extractBP(normalizedText),
    lmp: extractLMP(normalizedText, today),
    pregnancy_weeks: extractGestWeeks(normalizedText),
  };
  const keyMap = { bp: 'bp', blood_pressure: 'bp', lmp: 'lmp', pregnancy_weeks: 'pregnancy_weeks' };
  const verified = [], cleared = [];
  for (const [key, kind] of Object.entries(keyMap)) {
    if (!(key in out)) continue;
    const v = found[kind];
    if (v !== null && v !== undefined) { out[key] = String(v); verified.push(key); }
    else if (String(out[key] ?? '').trim()) { out[key] = ''; cleared.push(key); }
  }
  return { fields: out, verified, cleared };
}

// ── Modelning "to'qigan" raqamlarini tozalash ────────────────────────────────
// Lokal 7B model JSON shablondagi MISOL qiymatlarni ("52x38x45 mm", "28 kun") diktantda
// aytilmagan bo'lsa ham ko'chirib yozadi. Qiymatdagi har bir raqam diktantda bormi — tekshiramiz;
// yo'q bo'lsa qiymat bo'shatiladi (shifokor o'zi to'ldiradi).
const NUM_RE = /\d+(?:[.,]\d+)?/g;
const numsOf = (s) => (String(s ?? '').match(NUM_RE) || []).map((n) => n.replace(',', '.'));

/** Qiymat (matn yoki obyekt) ichida diktantda yo'q raqam bo'lsa — bo'shatadi. cleared ga yo'lni yozadi. */
export function groundNumbers(value, text, path = '', cleared = []) {
  const known = new Set(numsOf(text));
  const walk = (v, p) => {
    if (v && typeof v === 'object') {
      const o = Array.isArray(v) ? [] : {};
      for (const [k, x] of Object.entries(v)) o[k] = walk(x, p ? `${p}.${k}` : k);
      return o;
    }
    const s = String(v ?? '');
    const bad = numsOf(s).filter((n) => !known.has(n));
    if (bad.length) { cleared.push(p); return ''; }
    return v;
  };
  return { value: walk(value, path), cleared };
}

/** Prompt ichidagi JSON misollardagi qiymatlarni bo'shatadi: {"a":"52 mm"} -> {"a":""} */
export function stripExampleValues(prompt) {
  return String(prompt).replace(/("[A-Za-z_]+"\s*:\s*)"[^"\n]*"/g, '$1""');
}

// ── Dorilar ──────────────────────────────────────────────────────────────────
/** Model dorini obyekt/massiv qaytarsa ham o'qiladigan matn qiladi ("[object Object]" bo'lmasin). */
export function toText(v) {
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) return v.map(toText).filter(Boolean).join('; ');
  if (typeof v === 'object') {
    const o = v;
    const name = o.name ?? o.nomi ?? o.drug ?? o.dori ?? '';
    const rest = Object.entries(o).filter(([k]) => !['name', 'nomi', 'drug', 'dori'].includes(k)).map(([, x]) => toText(x));
    return [name, ...rest].map((x) => String(x).trim()).filter(Boolean).join(' ');
  }
  return String(v).trim();
}

const flat = (s) => String(s ?? '').toLowerCase().replace(/[’‘`ʻʼ´]/g, "'");

/** Dori nomi diktantda HAQIQATAN aytilganini tekshiradi (birinchi 5 harf); aytilmagan nom tashlanadi. */
export function groundMedicines(list, text) {
  const t = flat(text);
  return (Array.isArray(list) ? list : []).filter((m) => {
    const name = flat(typeof m === 'string' ? m : m?.name ?? m?.nomi ?? '').trim();
    return name.length >= 3 && t.includes(name.slice(0, 5));
  });
}

// ── Keyingi qadam (next_step): model emas, QOIDA ─────────────────────────────
// Lokal model aytilmagan joyda "labs" deb taxmin qilardi va aytilganini ("tahlillar...") o'tkazib yuborardi.
// Diktantdagi aniq so'zga qaraymiz; topilmasa null (shifokor o'zi tanlaydi).
export function decideNextStep(text) {
  const t = flat(text);
  if (/yotqiz|statsionar|stasionar|gospital/.test(t)) return 'admission';
  // Faqat BUYURTMA: "topshirsin", "tahlillar: ...". "tahlilida leykotsit 40" — natija, buyurtma emas.
  if (/topshir|qildir|tahlillar\s*:|tekshiruvga|analizga|tahlilga yozdim/.test(t)) return 'labs';
  if (/uyga|ambulator|uyda davol/.test(t)) return 'home';
  return null;
}

// ── Doza bilan aytilgan dorilar (model topmasa oxirgi zaxira) ────────────────
const DOSE_RE = /([A-Za-z'’ʻ-]{4,})\s+(\d+(?:[.,]\d+)?)\s*(milligramm|mikrogramm|mg|mkg|gramm|millilitr|ml|birlik|iu)\b/gi;
const NOT_DRUG = new Set(['kuniga', 'kunda', 'soatda', 'soatdan', 'har', 'bemor', 'yoshda', 'buyuraman', 'hajmi', 'hajmda', 'ichida', 'taxminan', 'jami']);
/** "Folat kislota 400 mikrogramm" -> ["Folat kislota 400 milligramm"...]. Faqat dozasi aniq aytilgan dorilar. */
export function extractDosedDrugs(text) {
  const out = []; const src = String(text ?? '');
  for (const m of src.matchAll(DOSE_RE)) {
    let name = m[1];
    if (NOT_DRUG.has(name.toLowerCase())) continue;
    const before = src.slice(0, m.index).trimEnd().split(/\s+/).pop() || '';
    if (/^kislota(si)?$/i.test(name) && before) name = `${before} ${name}`;
    out.push(`${name} ${m[2]} ${m[3]}`);
  }
  return [...new Set(out)];
}

// ── Modelning ortiqcha/to'qima so'zlarini tozalash ───────────────────────────
/**
 * Matndagi har bir so'z (>=4 harf, birinchi 5 harf) va raqam diktantda bormi — tekshiradi; yo'qlarini olib tashlaydi.
 * Haqiqiy holat: "Nifedipin 10 milligramm faqat qanday vaqt dozalib bo'lganiga o'xshash" -> "Nifedipin 10 milligramm".
 */
export function scrubUngrounded(text, transcript) {
  const t = flat(transcript);
  const nums = new Set(numsOf(transcript));
  return String(text ?? '').split(/(\s+)/).map((tok) => {
    if (!tok || /^\s+$/.test(tok)) return tok;
    const w = flat(tok).replace(/^[^a-z0-9а-яё']+|[^a-z0-9а-яё']+$/gi, '');
    if (!w) return tok;
    if (/^\d/.test(w)) return numsOf(w).every((n) => nums.has(n)) ? tok : '';
    if (w.length >= 4 && !t.includes(w.slice(0, 5))) return '';
    return tok;
  }).join('').replace(/\s{2,}/g, ' ').replace(/[;,]\s*$/, '').trim();
}

/** "tashxis ..." so'zidan keyingi ibora (dori nomi, raqam yoki nuqtada to'xtaydi). Yo'q bo'lsa ''. */
export function anchoredDiagnosis(text, drugNames = []) {
  const toks = String(text ?? '').replace(/\s+/g, ' ').trim().split(' ');
  const i = toks.findIndex((w) => /^(tashxis|diagnoz|диагноз)[:,]?$/i.test(w));
  if (i < 0) return '';
  const stop = new Set(drugNames.map((n) => flat(n).split(' ')[0]));
  const out = [];
  for (let k = i + 1; k < toks.length && out.length < 10; k++) {
    const bare = flat(toks[k]).replace(/[.,;:!?]+$/, '');
    if (/^\d/.test(bare) || stop.has(bare)) break;
    out.push(toks[k].replace(/[.;!?]+$/, ''));
    if (/[.;!?]$/.test(toks[k])) break;
  }
  return out.join(' ').trim();
}

// ── Hayotiy ko'rsatkichlar (obhod/hamshira): harorat, puls, nafas, SpO2 ──────
const inRange = (n, lo, hi) => Number.isFinite(n) && n >= lo && n <= hi;
// Homila yurak urishi (110–160) ona pulsi bo'lib yozilsa xavfli. Shubhali bo'lsa BO'SH qoldiriladi.
const FETAL = /homila(?!dor)|плод(?!н)|сердцебиен|сердебиен/;
// raqamdan keyin "ga 80" / "на 80" kelsa — bu qon bosimi, puls emas
const PULSE_NUM = String.raw`[^\d]{0,15}(\d{2,3})(?!\d|\s+\d|\s*(?:ga|на|\/|\\)\s*\d)`;

/** Ona pulsi: "puls"/"tomir urishi" ustun; "yurak urishi" faqat yaqinida homila tilga olinmagan bo'lsa */
function maternalPulse(t) {
  const sources = [
    { kw: String.raw`(?:puls\w*|tomir ur\w*|ps\b|пульс\w*)`, lookBack: 20 },
    { kw: String.raw`yurak urish\w*`, lookBack: 80 },
  ];
  for (const { kw, lookBack } of sources) {
    for (const m of t.matchAll(new RegExp(kw + PULSE_NUM, 'g'))) {
      if (FETAL.test(t.slice(Math.max(0, m.index - lookBack), m.index))) continue;
      const n = Number(m[1]);
      if (inRange(n, 30, 220)) return n;
    }
  }
  return undefined;
}

/** Homila tilga olingan, lekin ona pulsi aytilmagan: modelning "puls"i homilaniki bo'lishi mumkin — ishonilmaydi */
export function pulseMayBeFetal(text) {
  const t = String(text ?? '').toLowerCase();
  return FETAL.test(t) && maternalPulse(t) === undefined;
}

/** Diktantdan qoida bilan: {temperature, pulse, respiration, saturation} (topilmaganlari yo'q). */
export function extractVitals(text) {
  const t = String(text ?? '').toLowerCase().replace(/[’‘`ʻʼ´]/g, "'")
    .replace(/(\d{2})\s+butun\s+(\d)(?!\d)/g, '$1.$2'); // "36 butun 6" -> 36.6
  const out = {};
  const grab = (re, lo, hi, dec) => {
    const m = t.match(re);
    if (!m) return undefined;
    const n = Number(String(m[1]).replace(',', '.'));
    return inRange(n, lo, hi) ? (dec ? n : Math.round(n)) : undefined;
  };
  const temp = grab(/(?:harorat\w*|temp\w*|t°|температур\w*)[^\d]{0,15}(\d{2}(?:[.,]\d)?)/, 34, 42, true);
  const pulse = maternalPulse(t);
  // "nafas 18" — raqam bevosita kelsa; "nafas mashqlari 10 marta" olinmaydi
  const resp = grab(/(?:(?:nafas\s+(?:olish\s+)?soni|nafas olish|chdd|respirats\w*|частота дыхания)[^\d]{0,15}|\bnafas\s*[:—-]?\s*)(\d{1,2})(?!\d|\s+\d)/, 6, 60, false);
  const spo2 = grab(/(?:saturatsiya\w*|spo2|so2|kislorod\w*\s+to'yin\w*|сатурац\w*)[^\d]{0,15}(\d{2,3})(?!\d|\s+\d)/, 50, 100, false);
  if (temp !== undefined) out.temperature = temp;
  if (pulse !== undefined) out.pulse = pulse;
  if (resp !== undefined) out.respiration = resp;
  if (spo2 !== undefined) out.saturation = spo2;
  const bp = extractBP(t);
  if (bp) out.blood_pressure = bp;
  return out;
}

/**
 * Obhod: qoida topgan qiymat modeldan ustun. Qoida topmagan bo'lsa, model qiymati faqat raqami diktantda
 * bo'lsagina qoladi (aks holda NULL) — chunki bu qiymatlar to'g'ridan-to'g'ri xavfsizlik ogohlantirishlariga boradi.
 */
export function applyVitals(model, text) {
  const rule = extractVitals(text);
  const known = new Set(numsOf(text));
  const out = { ...model };
  const verified = [], cleared = [];
  for (const k of ['temperature', 'pulse', 'respiration', 'saturation', 'blood_pressure']) {
    if (rule[k] !== undefined) { out[k] = rule[k]; verified.push(k); continue; }
    const v = model?.[k];
    if (v === null || v === undefined || v === '') continue;
    if (numsOf(v).every((n) => known.has(n)) && !(k === 'pulse' && pulseMayBeFetal(text))) continue;
    out[k] = null; cleared.push(k);
  }
  return { fields: out, verified, cleared };
}
