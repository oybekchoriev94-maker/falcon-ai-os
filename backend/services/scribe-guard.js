// ============================================================
// AI Scribe: model javobini DIKTANT MATNIGA tekshirish.
//
// NEGA: jonli sinovda (2026-12) kichik LLM:
//  - diktantda yo'q tashxis ("Fever, ICD-10 B96.2"), dori ("Paracetamol 500 mg") va bemor ismini to'qidi;
//  - dori haqidagi gapdan UZI o'lchamlarini (jigar 150 mm, buyrak 100x45 mm...) to'qidi;
//  - ba'zan JSON o'rniga erkin matn qaytardi — tizim uni "muvaffaqiyatli" deb saqladi.
// Tibbiy yozuvda to'qilgan qiymatdan ko'ra BO'SH maydon yaxshi: shifokor o'zi to'ldiradi.
//
// Qoidalar (deterministik, modelga ishonmaymiz):
//  1. Natija tuzilmali obyekt bo'lishi shart (matn/xato — rad).
//  2. Matnli maydonda diktantda YO'Q raqam bo'lsa (1 xonali sonlardan tashqari) — maydon bo'shatiladi.
//  3. patient_name — kamida bir so'zi nutqda aytilgan bo'lishi shart; "Dori/Tashxis" kabi sarlavha so'zlari ism emas.
//  4. diagnosis / dori / protsedura nomi — diktantda izi bo'lmasa bo'shatiladi.
//  5. Boshqa matnli maydon (lotin diktantda) diktant bilan bitta ham umumiy so'zi bo'lmasa bo'shatiladi.
// Kirill (ruscha) diktantda 4–5-qoida o'chiriladi: model o'zbekcha shablonga tarjima qilishi mumkin.
// ============================================================

import { normalizeNumbersInText } from './itn-normalizer.js';
import { nameSpoken, toLatin, norm } from './voice-register-rules.js';

const HAS_CYR = /[а-яёўқғҳ]/i;
// Raqam tekshiruvidan ozod maydonlar (ICD kodi va h.k.)
const NUMBER_EXEMPT = new Set(['diagnosis', 'icd', 'icd10', 'icd_10', 'patient_name', 'specialization']);
const NAME_STOP = new Set([
  'dori', 'dorilar', 'tashxis', 'bemor', 'bemorning', 'shikoyat', 'shikoyati', 'shikoyatlar', 'ismi', 'ism',
  'familiya', 'diktant', 'xulosa', 'tavsiya', 'anamnez', 'ko\'rik', 'korik', 'tahlil', 'natija', 'nomalum',
]);
const DRUG_KEYS = new Set(['medicines', 'procedure']);
const SKIP_OVERLAP = new Set(['name', 'patient_name', 'specialization', 'date', 'language', 'icd', 'icd10', 'medication_check']);

function flatWord(s) {
  return norm(toLatin(s)).replace(/'/g, '');
}
function wordsOf(s) {
  return flatWord(s).split(/[^a-z0-9]+/).filter(Boolean);
}
function canonNum(x) {
  const n = Number(String(x).replace(',', '.'));
  return Number.isFinite(n) ? String(n) : String(x);
}
function numbersIn(s) {
  return (String(s ?? '').match(/\d+(?:[.,]\d+)?/g) || []).map(canonNum);
}

/** Natija tuzilmali obyektmi (model matn/xato qaytarmadimi) */
export function isStructuredResult(r) {
  return !!r && typeof r === 'object' && !Array.isArray(r) && !r.error && Object.keys(r).length > 0;
}

function isEmptyLeaf(v) {
  if (v == null) return true;
  if (typeof v === 'string') return !v.trim() || ['null', 'undefined', "yo'q", 'mavjud emas'].includes(v.trim().toLowerCase());
  if (Array.isArray(v)) return v.every(isEmptyLeaf);
  if (typeof v === 'object') return Object.values(v).every(isEmptyLeaf);
  return false;
}

/** Natijada patient_name va texnik maydonlardan tashqari kamida bitta to'ldirilgan maydon bormi */
export function hasContent(r) {
  if (!isStructuredResult(r)) return false;
  return Object.entries(r).some(([k, v]) => !['patient_name', 'specialization', 'medication_check'].includes(k) && !isEmptyLeaf(v));
}

/**
 * Modelning javobini diktantga tekshiradi va tasdiqlanmagan maydonlarni bo'shatadi (o'zgartirilgan nusxa qaytadi).
 * @returns {{data: object, removed: string[]}} removed — bo'shatilgan maydonlar yo'li (masalan "diagnosis", "measurements.jigar")
 */
export function groundScribeResult(result, transcript) {
  const text = String(transcript ?? '');
  const cyr = HAS_CYR.test(text);
  const spokenNums = new Set([...numbersIn(text), ...numbersIn(normalizeNumbersInText(text))]);
  const tWords = wordsOf(text);
  const tStems5 = new Set(tWords.map((w) => w.slice(0, 5)));
  const tStems3 = new Set(tWords.map((w) => w.slice(0, 3)));
  const removed = [];

  const numbersOk = (s) => numbersIn(s).every((n) => /^\d$/.test(n) || spokenNums.has(n));
  const overlaps = (s) => {
    const ws = wordsOf(s).filter((w) => w.length >= 5);
    if (!ws.length) return true; // faqat qisqa so'zlar ("yo'q", "normal") — tekshirib bo'lmaydi, qoldiramiz
    return ws.some((w) => tStems5.has(w.slice(0, 5)));
  };
  const drugSpoken = (s) => {
    const first = wordsOf(s).find((w) => w.length >= 4);
    if (!first) return true;
    return tStems3.has(first.slice(0, 3));
  };

  function cleanString(key, path, v) {
    if (isEmptyLeaf(v)) return v;
    if (key === 'patient_name') {
      const kept = nameSpoken(v, text).split(/\s+/).filter((t) => t && !NAME_STOP.has(flatWord(t)));
      const out = kept.join(' ');
      if (!out) removed.push(path);
      return out;
    }
    if (DRUG_KEYS.has(key)) {
      // "Amoksitsillin 500 mg, kuniga 3 mahal; Paratsetamol" — har bir dori qismi alohida tekshiriladi:
      // nomi nutqda aytilganmi (ruscha diktantda faqat raqam) va dozasi nutqdagi raqamga mosmi
      const parts = String(v).split(/;|\n|\.\s+(?=[A-ZА-Я])/).map((x) => x.trim()).filter(Boolean);
      const kept = parts.filter((p) => numbersOk(p) && (cyr || drugSpoken(p)));
      if (kept.length < parts.length) removed.push(path);
      return kept.join('; ');
    }
    if (!NUMBER_EXEMPT.has(key) && !numbersOk(v)) { removed.push(path); return ''; }
    if (cyr) return v; // ruscha diktant: tarjima/transliteratsiya tufayli so'z mosligini tekshirmaymiz
    if (key === 'diagnosis') {
      const ws = wordsOf(String(v).replace(/\(?\s*icd[-\s]?10[^)]*\)?/i, ' ')).filter((w) => w.length >= 5);
      if (ws.length && !ws.some((w) => tStems5.has(w.slice(0, 5)))) { removed.push(path); return ''; }
      return v;
    }
    if (!SKIP_OVERLAP.has(key) && !overlaps(v)) { removed.push(path); return ''; }
    return v;
  }

  function walk(key, path, v) {
    if (typeof v === 'string') return cleanString(key, path, v);
    if (typeof v === 'number') {
      if (Number.isInteger(v) && v >= 0 && v <= 9) return v;
      if (NUMBER_EXEMPT.has(key) || spokenNums.has(canonNum(v))) return v;
      removed.push(path); return null;
    }
    if (Array.isArray(v)) {
      if (key === 'medications') {
        const kept = v.filter((m) => {
          const name = m && typeof m === 'object' ? m.name : m;
          if (cyr || isEmptyLeaf(name)) return true;
          return drugSpoken(String(name));
        });
        if (kept.length < v.length) removed.push(path);
        return kept.map((m, i) => walk(key, `${path}[${i}]`, m));
      }
      return v.map((x, i) => walk(key, `${path}[${i}]`, x));
    }
    if (v && typeof v === 'object') {
      const out = {};
      for (const [k, x] of Object.entries(v)) out[k] = walk(k, path ? `${path}.${k}` : k, x);
      return out;
    }
    return v;
  }

  const data = {};
  for (const [k, v] of Object.entries(result)) {
    // medication_check keyin validateMedications bilan to'ldiriladi — kelgan bo'lsa ham ishonilmaydi
    if (k === 'medication_check') continue;
    data[k] = walk(k, k, v);
  }
  return { data, removed };
}

/** Foydalanuvchiga ko'rsatiladigan qisqa ogohlantirish matnlari */
export function groundingWarnings(removed) {
  if (!removed.length) return [];
  const names = [...new Set(removed.map((p) => p.split(/[.[]/)[0]))];
  return [`${names.join(', ')} — diktantda tasdiqlanmadi, bo'sh qoldirildi. Kerak bo'lsa qo'lda to'ldiring.`];
}

/**
 * Model javobini saqlashga tayyorlaydi: tuzilma bo'lmasa yoki diktantdan hech narsa tasdiqlanmasa — rad
 * (bo'sh/to'qima yozuv tibbiy kartaga tushmasin), aks holda tasdiqlanmagan maydonlar bo'shatilgan nusxa.
 * @returns {{ok:true, data:object, warnings:string[], removed:string[]}|{ok:false, code:string, error:string}}
 */
export function prepareScribeResult(result, transcript) {
  if (!isStructuredResult(result)) {
    return {
      ok: false,
      code: 'LLM_BAD_OUTPUT',
      error: "AI diktantni maydonlarga ajrata olmadi (javob tuzilmasiz). Diktant matni saqlandi — yo'nalishni tekshirib, qaytadan urinib ko'ring yoki matnni tahrirlab yuboring.",
    };
  }
  const { data, removed } = groundScribeResult(result, transcript);
  if (!hasContent(data)) {
    return {
      ok: false,
      code: 'NOTHING_EXTRACTED',
      error: "Diktantdan tanlangan yo'nalish shabloniga mos ma'lumot topilmadi. Yo'nalishni tekshiring (masalan, terapevt qabuli UZI shabloniga tushmasin).",
    };
  }
  return { ok: true, data, warnings: groundingWarnings(removed), removed };
}
