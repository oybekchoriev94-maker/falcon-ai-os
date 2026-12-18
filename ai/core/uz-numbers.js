// ============================================================
// O'zbekcha so'z bilan aytilgan sonlarni raqamga aylantirish.
//
// NEGA KOD, MODEL EMAS: STT sonlarni so'z bilan chiqaradi ("yigirma oktyabr",
// "bir yuz yigirma sakkiz"). Prompt'da "raqamlarda yozing" deyilsa ham lokal
// 7B model buni ishonchsiz bajaradi — haqiqiy sinovda "yigirma oktyabr"
// (20-okt) LMP sanasi 30-oktyabr bo'lib qoldi. Tibbiy kartada bunday xato
// xavfli, shuning uchun sonlar modelga yetmasdan oldin deterministik tarzda
// raqamga aylanadi.
// ============================================================

const UNITS = { bir: 1, ikki: 2, uch: 3, "to'rt": 4, besh: 5, olti: 6, yetti: 7, sakkiz: 8, "to'qqiz": 9 };
const TENS = { "o'n": 10, yigirma: 20, "o'ttiz": 30, qirq: 40, ellik: 50, oltmish: 60, yetmish: 70, sakson: 80, seksen: 80, "to'qson": 90 };
const NULL_WORDS = { nol: 0, nul: 0 };
// So'zga qo'shilishi mumkin bo'lgan qo'shimchalar: sakkizga, besh kunlik, o'ttizta...
const SUFFIX = "(?:ga|ta|da|dan|ni|ning|inchi|nchi|lik|ligi)?";

function canon(w) {
  return w.toLowerCase().replace(/[‘’ʻʼ`´]/g, "'");
}

function baseWord(w) {
  const c = canon(w);
  if (c in UNITS || c in TENS || c === 'yuz' || c === 'ming' || c in NULL_WORDS) return c;
  // qo'shimchani kesib ko'ramiz (uzunroqlari avval)
  // 'qa'/'ka': qirq+qa (qirqqa), ellik+ka (ellikka) — k/q dan keyin 'ga' o'zgaradi
  for (const suf of ['ligi', 'inchi', 'nchi', 'ning', 'dan', 'lik', 'ga', 'qa', 'ka', 'ta', 'da', 'ni']) {
    if (c.endsWith(suf)) {
      const b = c.slice(0, -suf.length);
      // "birlik"/"birligi" — o'lchov birligi (10 ming BIRLIK), "bir"+"lik" emas
      if (b === 'bir' && (suf === 'lik' || suf === 'ligi')) continue;
      if (b in UNITS || b in TENS || b === 'yuz' || b === 'ming') return b;
    }
  }
  return null;
}

/** "bir yuz yigirma sakkiz" -> 128; so'zlar ketma-ketligini qiymatga aylantiradi */
function valueOf(words) {
  let total = 0;
  let cur = 0;
  for (const w of words) {
    if (w in UNITS) cur += UNITS[w];
    else if (w in TENS) cur += TENS[w];
    else if (w in NULL_WORDS) cur += 0;
    else if (w === 'yuz') cur = (cur || 1) * 100;
    else if (w === 'ming') { total += (cur || 1) * 1000; cur = 0; }
  }
  return total + cur;
}

/**
 * Matndagi o'zbekcha son so'zlarini raqamga aylantiradi.
 * Misol: "yigirma sakkiz kun" -> "28 kun"; "o'ttiz yetti nuqta besh" -> "37.5";
 *        "bosim bir yuz yigirma sakkizga seksen" -> "bosim 128/80".
 */
export function normalizeUzbekNumbers(text) {
  if (!text || typeof text !== 'string') return text;
  const tokens = text.split(/(\s+)/); // bo'shliqlarni saqlaymiz
  const out = [];
  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i];
    // so'z + tinish belgisi ajratamiz ("sakkiz," -> "sakkiz" + ",")
    const m = tok.match(/^([^\s,.;:!?()]+)([,.;:!?()]*)$/);
    const base = m ? baseWord(m[1]) : null;
    if (!base) { out.push(tok); i += 1; continue; }

    // ketma-ket son so'zlarini yig'amiz (orada faqat bo'sh joy)
    const words = [base];
    let prevSuffixed = canon(m[1]) !== base;
    let trail = m[2];
    let j = i + 1;
    while (!trail && j + 1 < tokens.length && /^\s+$/.test(tokens[j])) {
      const m2 = tokens[j + 1].match(/^([^\s,.;:!?()]+)([,.;:!?()]*)$/);
      const b2 = m2 ? baseWord(m2[1]) : null;
      if (!b2) break;
      // Alohida son boshlanishi: qo'shimchali so'zdan keyin ("sakkizga seksen"),
      // o'nlikdan/birlikdan keyin yangi o'nlik, birlikdan keyin yangi birlik.
      const prev = words[words.length - 1];
      if (prevSuffixed || (b2 in TENS && (prev in TENS || prev in UNITS)) || (b2 in UNITS && prev in UNITS)) break;
      words.push(b2); prevSuffixed = canon(m2[1]) !== b2; trail = m2[2]; j += 2;
    }
    // "nol" yolg'iz kelsa ham son; "bir/ikki" kabi so'zlar ham raqamga o'tadi
    out.push(String(valueOf(words)) + trail);
    i = j;
  }
  let res = out.join('');

  // "37 nuqta 5" -> "37.5"
  res = res.replace(/(\d+)\s+nuqta\s+(\d+)/gi, '$1.$2');
  // Qon bosimi: "bosim 128 80" / "bosim 128 ga 80" -> "bosim 128/80"
  res = res.replace(/(\b(?:bosim|aqb|ad)\w*[^\d.]{0,24}?)(\d{2,3})\s+(\d{2,3})\b/gi, '$1$2/$3');
  return res;
}
