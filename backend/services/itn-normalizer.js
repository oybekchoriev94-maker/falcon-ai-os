// ============================================================
// FALCON AI OS — Inverse Text Normalization (ITN)
// O'zbek va Rus tillaridagi son so'zlarni raqamlarga aylantirish
// Masalan: "bir yuz qirq besh" -> "145", "yigirma to'rt ga o'n besh" -> "24x15"
// "bir yuz yigirma ga sakson" -> "120/80", "o'ttiz yetti butun olti" -> "37.6"
// ============================================================

const UZ_NUMS = {
  'nol': 0, 'bir': 1, 'ikki': 2, 'uch': 3, 'to\'rt': 4, 'tort': 4,
  'besh': 5, 'olti': 6, 'yetti': 7, 'sakkiz': 8, 'to\'qqiz': 9, 'toqqiz': 9,
  'o\'n': 10, 'on': 10, 'yigirma': 20, 'o\'ttiz': 30, 'ottiz': 30, 'qirq': 40,
  'ellik': 50, 'oltmish': 60, 'yetmish': 70, 'sakson': 80, 'to\'qson': 90, 'toqson': 90,
  'yuz': 100, 'ming': 1000
};

const RU_NUMS = {
  'ноль': 0, 'один': 1, 'одна': 1, 'два': 2, 'две': 2, 'три': 3, 'четыре': 4,
  'пять': 5, 'шесть': 6, 'семь': 7, 'восемь': 8, 'девять': 9, 'десять': 10,
  'одиннадцать': 11, 'двенадцать': 12, 'тринадцать': 13, 'четырнадцать': 14,
  'пятнадцать': 15, 'шестнадцать': 16, 'семнадцать': 17, 'восемнадцать': 18, 'девятнадцать': 19,
  'двадцать': 20, 'тридцать': 30, 'сорок': 40, 'пятьдесят': 50, 'шестьдесят': 60,
  'семьдесят': 70, 'восемьдесят': 80, 'девяносто': 90,
  'сто': 100, 'двести': 200, 'триста': 300, 'четыреста': 400, 'пятьсот': 500,
  'шестьсот': 600, 'семьсот': 700, 'восемьсот': 800, 'девятьсот': 900,
  'тысяча': 1000, 'тысячи': 1000, 'тысяч': 1000
};

function cleanWord(w) {
  return String(w || '').toLowerCase().replace(/[,.:;!?()]/g, '');
}

function isNumWord(w) {
  const clean = cleanWord(w);
  return UZ_NUMS[clean] !== undefined || RU_NUMS[clean] !== undefined;
}

// "ikkinchi" -> "ikki", "beshinchi" -> "besh", "yigirmanchi" -> "yigirma"; son so'zi bo'lmasa null
function ordinalBase(w) {
  const c = cleanWord(w).replace(/[‘’ʻʼ`´]/g, "'");
  const m = c.match(/^(.+?)(?:inchi|nchi)$/);
  if (!m) return null;
  // "birinchi"/"uchinchi" -> bir/uch; "to'rtinchi" -> to'rt; "oltinchi" -> olti (olti+nchi)
  const cands = [m[1], m[1] + 'i', m[1] + 'a'];
  for (const b of cands) if (UZ_NUMS[b] !== undefined && b !== 'on') return b;
  return null;
}

function getNumVal(w) {
  const clean = cleanWord(w);
  return UZ_NUMS[clean] ?? RU_NUMS[clean] ?? null;
}

/**
 * Matndagi barcha son so'zlarini aniq raqamlarga aylantiradi.
 * @param {string} text - Kiruvchi ovozli transkript
 * @returns {string} - Raqamlar bilan normallashgan matn
 */
export function normalizeNumbersInText(text) {
  if (!text || typeof text !== 'string') return '';
  const words = text.split(/\s+/);
  // "ming to'qqiz yuz to'qson ikkinchi yil" — yil tartib son bilan aytiladi (-inchi/-nchi).
  // "yil" oldidagi tartib sonni oddiy songa qaytaramiz, aks holda 1992 o'rniga "1990 ikkinchi" chiqadi.
  for (let k = 0; k + 1 < words.length; k++) {
    if (/^yil/i.test(cleanWord(words[k + 1]))) {
      const base = ordinalBase(words[k]);
      if (base) words[k] = base + (words[k].match(/[,.:;!?]+$/)?.[0] || '');
    }
  }
  const resultWords = [];
  let i = 0;

  while (i < words.length) {
    const w = words[i];

    if (isNumWord(w)) {
      let currentTotal = 0;
      let temp = 0;
      let hadTens = false;
      let hadUnit = false;
      let trailingPunct = w.match(/[,.:;!?]+$/)?.[0] || '';
      let j = i;

      while (j < words.length && isNumWord(words[j])) {
        const val = getNumVal(words[j]);
        trailingPunct = words[j].match(/[,.:;!?]+$/)?.[0] || '';

        // O'nlikdan keyin birlik kelgan bo'lsa (masalan 93) va keyingi so'z ming bo'lmasa — bu yangi son
        if (hadUnit && val !== 1000) break;
        // O'nlikdan keyin yuzlik kelsa (masalan 90 dan keyin 100) — yangi son
        if (hadTens && val === 100) break;

        if (val === 1000) {
          const base = (currentTotal + temp) || 1;
          currentTotal = base * 1000;
          temp = 0;
          hadTens = false;
          hadUnit = false;
        } else if (val === 100) {
          if (temp > 0 && temp < 10) temp = temp * 100;
          else temp = 100;
          currentTotal += temp;
          temp = 0;
          hadTens = false;
          hadUnit = false;
        } else if (val >= 10 && val <= 90) {
          if (hadTens) break;
          temp += val;
          hadTens = true;
        } else {
          // Birlik (0-9)
          if (temp > 0 && !hadTens && temp < 10) break;
          temp += val;
          if (hadTens) hadUnit = true;
        }
        j++;
      }
      currentTotal += temp;

      // Kasr sonlar ("o'ttiz yetti butun olti" -> 37.6, "тридцать семь и пять" -> 37.5)
      if (j < words.length) {
        const nextClean = cleanWord(words[j]);
        if (['butun', 'vergul', 'nuqta', 'и', 'запятая'].includes(nextClean)) {
          if (j + 1 < words.length && isNumWord(words[j + 1])) {
            const decVal = getNumVal(words[j + 1]);
            currentTotal = parseFloat(`${currentTotal}.${decVal}`);
            trailingPunct = words[j + 1].match(/[,.:;!?]+$/)?.[0] || '';
            j += 2;
          }
        }
      }

      // Qon bosimi yoki o'lcham ("120 ga 80" -> 120/80, "24 ga 15" -> 24x15, "24 на 15" -> 24x15)
      let combined = `${currentTotal}`;
      if (j < words.length) {
        const nextClean = cleanWord(words[j]);
        if (['ga', 'na', 'на'].includes(nextClean)) {
          if (j + 1 < words.length && isNumWord(words[j + 1])) {
            let secondTotal = 0;
            let secTemp = 0;
            let k = j + 1;
            while (k < words.length && isNumWord(words[k])) {
              const val = getNumVal(words[k]);
              trailingPunct = words[k].match(/[,.:;!?]+$/)?.[0] || '';
              secTemp += val;
              k++;
            }
            secondTotal += secTemp;
            if (currentTotal >= 80 && secondTotal >= 40 && secondTotal <= 130) {
              combined = `${currentTotal}/${secondTotal}`;
            } else {
              combined = `${currentTotal}x${secondTotal}`;
            }
            j = k;
          }
        }
      }

      resultWords.push(combined + trailingPunct);
      i = j;
    } else {
      resultWords.push(w);
      i++;
    }
  }

  return joinPhoneDigitRuns(resultWords.join(' '));
}

/**
 * Bo'laklab aytilgan telefon raqamini bitta raqamga birlashtiradi:
 *   "90 123 45 67" -> "901234567";  "8, 8, 4, 5, 6, 1, 2, 3. 0" -> "884561230".
 * Faqat ketma-ket raqam guruhlarining jami 9 ta raqam (yoki 998 bilan 12 ta) bo'lsa —
 * o'zbek mobil raqami. "120/80", "24x15", "37.5" kabi o'lchovlarga tegmaydi.
 */
function joinPhoneDigitRuns(text) {
  return text.replace(/(?<![\d./x-])\d{1,3}(?:[,.]?\s+\d{1,3})+(?![\d/x]|\.\d)/g, (run) => {
    const digits = run.replace(/\D/g, '');
    if (digits.length === 9 || (digits.length === 12 && digits.startsWith('998'))) return digits;
    return run;
  });
}
