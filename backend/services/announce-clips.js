// ============================================================
// Navbat chaqiruvi uchun TAYYOR ovoz bo'laklari.
//
// NEGA: OmniVoice klinikada protsessorda ishlaydi va bitta gapni 30 soniyada
// ulgurmaydi (videokartada joy yo'q). Shuning uchun e'lonlar bir marta oldindan
// tayyorlanadi (scripts/tts-prepare-announcements.js) va darhol chalinadi.
// Bo'laklarda bemor ismi yo'q — kutish zalida ism o'qilmaydi.
// ============================================================

import fs from 'node:fs/promises';
import path from 'node:path';

// Doimiy volume ichida (app-voice) — deploy'da yo'qolmaydi
const DIR = process.env.ANNOUNCE_DIR
  || path.join(process.env.VOICE_DIR || '/app/voice-recordings', 'announce');

export const MAX_NUMBER = 100;

const ONES = ['', 'bir', 'ikki', 'uch', "to'rt", 'besh', 'olti', 'yetti', 'sakkiz', "to'qqiz"];
const TENS = ['', "o'n", 'yigirma', "o'ttiz", 'qirq', 'ellik', 'oltmish', 'yetmish', 'sakson', "to'qson"];

/** 1..999 -> "o'n ikki" (TTS raqamni o'zi noto'g'ri o'qimasin) */
export function numberToUz(n) {
  const h = Math.floor(n / 100);
  return [h ? `${ONES[h]} yuz` : '', TENS[Math.floor(n / 10) % 10], ONES[n % 10]].filter(Boolean).join(' ');
}

/** "N12" -> navbat-12; bron kodi yoki katta raqam -> umumiy */
export function clipNameForCode(code) {
  const n = Number(/^N(\d+)$/.exec(String(code || ''))?.[1]);
  return n >= 1 && n <= MAX_NUMBER ? `navbat-${n}` : 'umumiy';
}

export function clipText(name) {
  const n = Number(/^navbat-(\d+)$/.exec(name)?.[1]);
  return n
    ? `Diqqat! Navbat raqami ${numberToUz(n)}. Qabulga marhamat.`
    : 'Diqqat! Navbatdagi bemor, qabulga marhamat.';
}

/** Tayyorlash tartibi: avval umumiy (zaxira), keyin raqamlar */
export function allClipNames() {
  return ['umumiy', ...Array.from({ length: MAX_NUMBER }, (_, i) => `navbat-${i + 1}`)];
}

const file = (name, dir) => path.join(dir, `${name}.wav`);
const read = (name, dir) => fs.readFile(file(name, dir)).catch(() => null);

export const hasClip = (name, dir = DIR) => fs.access(file(name, dir)).then(() => true, () => false);

/** Yarim yozilgan fayl chalinmasin: avval vaqtinchalik nomga, keyin almashtiriladi */
export async function saveClip(name, buffer, dir = DIR) {
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(`${file(name, dir)}.tmp`, buffer);
  await fs.rename(`${file(name, dir)}.tmp`, file(name, dir));
}

/** Chaqiruv kodlari -> WAV bo'laklari (tayyor bo'lmaganlari tashlanadi) */
export async function loadClips(codes, dir = DIR) {
  const out = [];
  let prev = '';
  for (const code of codes) {
    let name = clipNameForCode(code);
    let buf = await read(name, dir);
    if (!buf && name !== 'umumiy') { name = 'umumiy'; buf = await read(name, dir); }
    if (!buf || name === prev) continue;
    prev = name;
    out.push(buf);
  }
  return out;
}
