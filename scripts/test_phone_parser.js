// Test Uzbek spoken phone parser
import { normalizeNumbersInText } from '../backend/services/itn-normalizer.js';

function extractUzbekPhone(rawText) {
  if (!rawText) return null;
  const s = String(rawText).toLowerCase().replace(/[’‘`ʻʼ´]/g, "'");

  // 1. Agar to'g'ridan-to'g'ri raqamlar bo'lsa
  const directDigits = s.replace(/\D/g, '');
  if (directDigits.length >= 9) {
    const tail = directDigits.slice(-9);
    if (/^[0-9]{9}$/.test(tail)) return `+998${tail}`;
  }

  // 2. So'zlardan raqamlarga o'girish
  const UZ_NUMS = {
    'nol': 0, 'zero': 0, 'bir': 1, 'ikki': 2, 'uch': 3, 'to\'rt': 4, 'tort': 4,
    'besh': 5, 'olti': 6, 'yetti': 7, 'sakkiz': 8, 'to\'qqiz': 9, 'toqqiz': 9,
    'o\'n': 10, 'on': 10, 'yigirma': 20, 'o\'ttiz': 30, 'ottiz': 30, 'qirq': 40,
    'ellik': 50, 'oltmish': 60, 'yetmish': 70, 'sakson': 80, 'to\'qson': 90, 'toqson': 90
  };

  const words = s.split(/[^a-z0-9'ʼ]+/).filter(Boolean);
  let digitString = '';
  let i = 0;

  while (i < words.length) {
    const w = words[i];

    // Raqam bo'lsa (masalan "93", "555")
    if (/^\d+$/.test(w)) {
      digitString += w;
      i++;
      continue;
    }

    // Yuzlik holati: "besh yuz" -> 500, "uch yuz" -> 300, "bir yuz" -> 100
    if (UZ_NUMS[w] !== undefined && words[i + 1] === 'yuz') {
      let hundredVal = UZ_NUMS[w] * 100;
      i += 2;
      // Yuzlikdan keyin o'nlik va birlik kelishi mumkin: "uch yuz o'n ikki" -> 312
      if (i < words.length && UZ_NUMS[words[i]] !== undefined && UZ_NUMS[words[i]] >= 10 && UZ_NUMS[words[i]] <= 90) {
        hundredVal += UZ_NUMS[words[i]];
        i++;
      }
      if (i < words.length && UZ_NUMS[words[i]] !== undefined && UZ_NUMS[words[i]] < 10) {
        hundredVal += UZ_NUMS[words[i]];
        i++;
      }
      digitString += String(hundredVal);
      continue;
    }

    if (w === 'yuz') {
      let hundredVal = 100;
      i++;
      if (i < words.length && UZ_NUMS[words[i]] !== undefined && UZ_NUMS[words[i]] >= 10 && UZ_NUMS[words[i]] <= 90) {
        hundredVal += UZ_NUMS[words[i]];
        i++;
      }
      if (i < words.length && UZ_NUMS[words[i]] !== undefined && UZ_NUMS[words[i]] < 10) {
        hundredVal += UZ_NUMS[words[i]];
        i++;
      }
      digitString += String(hundredVal);
      continue;
    }

    // O'nlik + birlik: "to'qson uch" -> 93, "yigirma bir" -> 21, "qirq besh" -> 45
    if (UZ_NUMS[w] !== undefined && UZ_NUMS[w] >= 10 && UZ_NUMS[w] <= 90) {
      let tensVal = UZ_NUMS[w];
      i++;
      if (i < words.length && UZ_NUMS[words[i]] !== undefined && UZ_NUMS[words[i]] < 10) {
        tensVal += UZ_NUMS[words[i]];
        i++;
      }
      digitString += String(tensVal);
      continue;
    }

    // Bittalik raqam: "nol", "bir", "ikki", "to'qqiz"
    if (UZ_NUMS[w] !== undefined && UZ_NUMS[w] < 10) {
      digitString += String(UZ_NUMS[w]);
      i++;
      continue;
    }

    // Raqam bo'lmagan so'z uchrasa, agar hozirgacha 9+ ta raqam to'plangan bo'lsa to'xtaymiz
    if (digitString.length >= 9) {
      break;
    } else {
      // 9 taga yetmagan va o'zbek mobil kodi (90, 91, 93, 94, 95, 97, 98, 99, 88, 77, 33) bilan boshlanmagan bo'lsa tashlaymiz
      if (!/^(9[0-9]|88|77|33)/.test(digitString)) {
        digitString = '';
      }
    }
    i++;
  }

  // O'zbekiston raqami 9 xonali (masalan 935552109)
  const match = digitString.match(/(9[0-9]{8}|88[0-9]{7}|77[0-9]{7}|33[0-9]{7})/);
  if (match) {
    return `+998${match[0]}`;
  }
  if (digitString.length >= 9) {
    return `+998${digitString.slice(-9)}`;
  }
  return null;
}

const tests = [
  "Telefonim to'qson uch besh yuz ellik besh yigirma bir nol to'qqiz",
  "Nomerim to'qson yetti bir yuz yigirma uch qirq besh oltmish yetti",
  "Raqamim to'qson to'rt uch yuz o'n ikki o'ttiz to'rt ellik olti",
  "Telefon 93 555 21 09",
  "to'qqiz bir ikki uch to'rt besh olti yetti sakkiz",
  "bemor Alisher Berdiyev telefon 99 876 54 32 Barno opaga",
];

for (const t of tests) {
  console.log(`[INPUT]: ${t}`);
  console.log(`  -> [PHONE]: ${extractUzbekPhone(t)}`);
}
