// ============================================================
// 003-forma bo'limlari — yagona manba (ekran, ovozdan to'ldirish, tekshiruv va chop etish shu yerdan oladi).
//
// KUNDALIK shabloni klinika qog'ozidagi "Vrach ko'rigi" blankidan: variantlar ichidan "tagiga chiziladi".
// Belgilash MODELGA ISHONILMAYDI: variant faqat diktantda o'z mavzusi yonida aytilgan bo'lsa belgilanadi.
// Aytilmagan yoki ikki xil aytilgan bo'lsa — bo'sh qoladi, shifokor o'zi belgilaydi.
// Qoidalar o'zbekcha; ruscha diktantda matn saqlanadi, belgilar qo'lda qo'yiladi.
// ============================================================

import { restoreUzbekApostrophes } from '../core/uz-medical-orthography.js';
import { normalizeUzbekOrthography } from '../core/uz-orthography.js';

/** Bo'limlar qog'ozdagi tartibda. `voice` — ovozli to'ldirish ulangan bo'limlar. */
export const SECTIONS = [
  { key: 'cover', title: 'Muqova', who: 'Qabulxona, shifokor' },
  { key: 'intake', title: "Qabul bo'limidagi birlamchi ko'rik", who: 'Qabul shifokori', table: 'patient_intake_examinations', voice: true },
  { key: 'epi', title: 'SanPIN epid-anamnez', who: 'Qabul shifokori', table: 'patient_epi_anamnesis', voice: true },
  { key: 'doctor_exam', title: "Davolovchi vrach ko'rigi", who: 'Davolovchi shifokor', table: 'clinical_diagnoses', voice: true },
  { key: 'head_review', title: "Bo'lim shifokori ko'rigi", who: "Bo'lim mudiri", voice: true },
  { key: 'kundalik', title: "Kundalik (vrach ko'rigi)", who: 'Davolovchi shifokor', table: 'daily_notes', voice: true },
  { key: 'operation', title: "Operatsiya va tug'ruq bayonnomasi", who: 'Jarroh, akusher', table: 'operation_protocols' },
  { key: 'birth', title: "Tug'ruq tarixi (096)", who: 'Akusher, doya', voice: true },
  { key: 'labs', title: 'Tekshiruv rejasi', who: 'Shifokor', table: 'lab_orders' },
  { key: 'medications', title: "Dori varag'i", who: 'Shifokor, hamshira', table: 'prescriptions' },
  { key: 'final', title: 'Yakuniy xulosa', who: 'Uch imzo', table: 'discharges' },
];

// match — diktantdagi shakllar; value — qog'ozdagi yozuv
const o = (value, match) => ({ value, match });

export const KUNDALIK_CHECKS = [
  {
    key: 'complaint_list', label: 'Shikoyati', multi: true, topic: /shikoyat/,
    options: [
      o('darmonsizlik', /darmonsiz|holsiz/), o('bosh aylanishi', /bosh(?:i)? aylan/),
      o("ko'ngil aynishi", /ko'ngl?i(?:l)? ayn/), o('qon ketishi', /qon ket/),
      o("yara sohasida og'riq", /(?:yara|jarohat|chok)\w*\s+(?:soha|joy)\w*\s+og'ri/),
      o("tana harorati ko'tarilishi", /harorat\w*\s+ko'taril|isitma/),
      o('qorin damlashi', /qor(?:i)?n\w*\s+dam/), o('axlat chiqmasligi', /axlat\w*\s+chiqma|ich\w*\s+kelmasli/),
    ],
  },
  {
    key: 'general', label: 'Umumiy ahvoli', topic: /umumiy ahvol|ahvoli/,
    options: [
      o('qoniqarli', /qoniqarli/), o("salbiy o'zgarishlarsiz", /salbiy o'zgarish\w*siz/),
      o("og'ir", /(?<!o'ta )(?<!o'rta )og'ir(?!lik)/), o("o'ta og'ir", /o'ta og'ir/),
    ],
  },
  {
    key: 'skin', label: 'Teri va shilliq qavatlari', topic: /\bteri\w*|shilliq/,
    options: [
      o('och pushti', /och pushti/), o('oqimtir', /oqimtir|oqargan/),
      o("sarg'ish", /sarg'/), o('rangpar', /rangpar/),
    ],
  },
  {
    key: 'abdomen', label: 'Qorni', multi: true, topic: /\bqorni\b(?!\s+dam\w*shi)|\bqorin\s+(?=yumshoq|og'riq|damlagan)/,
    options: [
      o('yumshoq', /yumshoq/), o("og'riqsiz", /og'riqsiz/),
      o("og'riqli", /og'riqli/), o('damlagan', /damlagan/),
    ],
  },
  {
    key: 'peristalsis', label: 'Ichak peristaltikasi', topic: /peristal|perestalt/,
    options: [o('eshitiladi', /eshitil(?:adi|yapti|moqda)/), o('eshitilmaydi', /eshitilma/)],
  },
  {
    key: 'liver', label: 'Jigar va taloq', topic: /jigar|taloq/,
    options: [o('kattalashgan', /kattalashgan/), o('kattalashmagan', /kattalashmagan/)],
  },
  {
    key: 'pasternatsky', label: 'Pasternatskiy simptomi', topic: /pasternat?s?k/,
    options: [o('manfiy', /manfiy/), o('musbat', /musbat/)],
  },
  {
    key: 'stool', label: 'Ich kelishi', multi: true, topic: /\bich(?:i)?\s+(?=kel|qot|yumshoq|qattiq)|najas|\baxlat/,
    options: [
      o("kelgani yo'q", /kelgani yo'q|kelmagan|kelmadi|kelmayapti/), o('keladi', /\bkeladi|\bkeldi|\bkelyapti/),
      o('yumshoq', /yumshoq/), o('qattiq', /qattiq/),
    ],
  },
  {
    key: 'urine', label: 'Peshobi', multi: true, topic: /peshob|siydik|siyish/,
    options: [
      o('muntazam', /muntazam/), o('kateter yordamida', /kat[ei]t[ei]r/),
      o('mustaqil ravishda', /mustaqil|o'zi siy/),
    ],
  },
  {
    key: 'wound', label: 'Jarohati', multi: true, topic: /jarohat|\bchok\b|\bchoki/,
    options: [
      o('toza', /\btoza/), o('bitishi birlamchi', /birlamchi/), o('yiringli', /yiring/),
      o('qizargan', /qizar/), o("aseptik bog'lam qo'yildi", /aseptik|bog'lam/),
    ],
  },
];

// Shablondan tashqari mavzu boshlandi — oldingi band shu yerda tugaydi
const STOP_TOPICS = /qon bosimi|\bbosim|\bpuls|harorat\w*(?!\w*\s+ko'taril)|tashxis|davolash|\breja|tavsiya|buyuril/;
const NEGATED = /^\w*(?:\s+[\w']+)?\s+(?:yo'q|emas|kuzatilm|aniqlanm)/;

const clean = (text) => restoreUzbekApostrophes(normalizeUzbekOrthography(text)).toLowerCase();

/** Diktantni mavzu boshlanishlari bo'yicha bo'laklaydi: { general: "...", skin: "..." } */
function segments(text) {
  const marks = [];
  for (const f of [...KUNDALIK_CHECKS, { key: null, topic: STOP_TOPICS }]) {
    for (const m of text.matchAll(new RegExp(f.topic.source, 'g'))) marks.push({ at: m.index, key: f.key });
  }
  marks.sort((a, b) => a.at - b.at);
  const out = {};
  marks.forEach((mark, i) => {
    if (!mark.key) return;
    // Shikoyat ichidagi "qorni damlagan", "yara sohasi" shikoyatning o'zi — bo'lakni kesmaydi
    const next = marks.slice(i + 1).find((n) => n.key !== mark.key);
    out[mark.key] = `${out[mark.key] || ''} ${text.slice(mark.at, next ? next.at : text.length)}`;
  });
  return out;
}

function spoken(segment, re) {
  const g = new RegExp(re.source, 'g');
  for (const m of segment.matchAll(g)) {
    if (!NEGATED.test(segment.slice(m.index + m[0].length))) return true;
  }
  return false;
}

/** Diktantdan shablon belgilari. Faqat aytilgan bandlar qaytadi. */
export function parseKundalikChecks(transcript) {
  const seg = segments(clean(transcript));
  const out = {};
  for (const f of KUNDALIK_CHECKS) {
    if (!seg[f.key]) continue;
    const hits = f.options.filter((opt) => spoken(seg[f.key], opt.match)).map((opt) => opt.value);
    if (f.multi) { if (hits.length) out[f.key] = hits; } else if (hits.length === 1) out[f.key] = hits[0];
  }
  return out;
}

// Belgilar ro'yxatida yo'q, lekin ko'rikka tegishli mavzular
const EXAM_TOPICS = /\b(?:yurak|o'pka|vezikulyar|xirillash|nafas(?:i| ol)|tomoq|til(?:i)?\b|bachadon|ajralma|loxi|sut bez|ko'krak|limfa|shish|oyoq|hushi|es-hushi|ko'z|buyrak|refleks|qin\b|homila|qorin|qorni)/;
const PLAN = /davolash|\breja|tavsiya|buyuril|tayinla/;
const NOT_EXAM = /shikoyat|qon bosimi|\bbosim|\bpuls|harorat|saturatsiya|nafas(?: soni)?\s*\d|tashxis/;

/**
 * Diktantdagi ko'rik gaplari, belgilar qamramaganlari — SO'ZMA-SO'Z (model yozmaydi).
 * Mavzusiz bo'lak ("..., ritmik") oldingisiga ergashadi. Reja boshlangach hech narsa olinmaydi.
 */
export function extractExamText(transcript) {
  const text = restoreUzbekApostrophes(normalizeUzbekOrthography(String(transcript ?? '')));
  const runs = [];
  let open = false;
  // "120, 80" va "36.8" bo'linmaydi
  for (const part of text.split(/[.;!?]+(?!\d)|,(?!\s*\d)/)) {
    const clause = part.replace(/^\s*(?:obxod|obhod)\s*:\s*/i, '').trim();
    const low = clause.toLowerCase();
    if (!clause) continue;
    if (PLAN.test(low)) break;
    if (NOT_EXAM.test(low)) { open = false; continue; }
    const topic = KUNDALIK_CHECKS.find((f) => f.topic.test(low));
    // Belgiga aylangan gap takrorlanmaydi; aylanmagani ("teri quruq") matnda qoladi
    if (topic && parseKundalikChecks(clause)[topic.key]) { open = false; continue; }
    if (topic || EXAM_TOPICS.test(low)) {
      if (open) runs.at(-1).push(clause); else runs.push([clause]);
      open = true;
    } else if (open) runs.at(-1).push(clause);
  }
  return runs.map((r) => `${r.join(', ').replace(/^./, (c) => c.toUpperCase())}.`).join(' ');
}

/** Faqat shablonda bor variantlar qoladi (mijozdan kelgan qiymatga ishonilmaydi) */
export function sanitizeChecks(checks) {
  const out = {};
  for (const f of KUNDALIK_CHECKS) {
    const allowed = f.options.map((opt) => opt.value);
    const given = [].concat(checks?.[f.key] ?? []).filter((v) => allowed.includes(v));
    if (!given.length) continue;
    out[f.key] = f.multi ? [...new Set(given)] : given[0];
  }
  return out;
}

/** Belgilardan qog'ozdagi matn: "Umumiy ahvoli: qoniqarli. Qorni: yumshoq, og'riqsiz." */
export function composeChecks(checks, keys) {
  return KUNDALIK_CHECKS
    .filter((f) => keys.includes(f.key) && checks?.[f.key]?.length)
    .map((f) => `${f.label}: ${[].concat(checks[f.key]).join(', ')}.`)
    .join(' ');
}

export const OBJECTIVE_KEYS = KUNDALIK_CHECKS.map((f) => f.key).filter((k) => k !== 'complaint_list');

/** Ekran uchun (regex'larsiz) */
export function publicChecks() {
  return KUNDALIK_CHECKS.map((f) => ({ key: f.key, label: f.label, multi: !!f.multi, options: f.options.map((x) => x.value) }));
}
