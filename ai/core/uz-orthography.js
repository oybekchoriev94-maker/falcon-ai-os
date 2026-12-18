// ============================================================
// O'zbek lotin imlosini tenglashtirish.
//
// NEGA: tinyasr o'zbek modeli Turkcha-lotin harflar bilan yozadi (ş, ç, ö, ğ), Whisper esa
// standart "sh", "ch", "o'", "g'" bilan. Tizim (shifokor/bemor qidirish, dori nomlari, ITN) standart
// imloni kutadi. Bu harflar standart o'zbek lotinida uchramaydi, shuning uchun almashtirish xavfsiz.
// ============================================================

const APOS = /[ʻʼ‘’`´′]/g;
const MAP = { 'ş': 'sh', 'Ş': 'Sh', 'ç': 'ch', 'Ç': 'Ch', 'ö': "o'", 'Ö': "O'", 'ğ': "g'", 'Ğ': "G'" };

export function normalizeUzbekOrthography(text) {
  return String(text ?? '')
    .replace(/[şŞçÇöÖğĞ]/g, (c) => MAP[c])
    .replace(APOS, "'");
}
