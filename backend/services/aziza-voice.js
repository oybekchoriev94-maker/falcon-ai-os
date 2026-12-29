// ============================================================
// Azizaning oldindan yozilgan ovozi.
//
// Klinikada jonli sintez videokartaga sig'maydi, shuning uchun tasdiqlangan
// matnlar bir marta ayol ovozida yozib qo'yiladi. Fayl nomi — o'qiladigan
// matnning xeshi: shifokor matnni o'zgartirsa, eski ovoz O'ZI chalinmay
// qoladi (bemor eshitgani ekrandagidan farq qilmaydi).
//
//   node scripts/aziza-voice-list.js   → qaysi matnlar hali yozilmagan
// ============================================================

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { numberToUz } from './announce-clips.js';

// Doimiy volume ichida (app-voice) — deploy'da yo'qolmaydi
const DIR = process.env.AZIZA_VOICE_DIR
  || path.join(process.env.VOICE_DIR || '/app/voice-recordings', 'aziza');

const ordinal = (n) => {
  const w = numberToUz(Number(n));
  return w + (/[aeiou]$/.test(w) ? 'nchi' : 'inchi');
};
// "1.5" → "bir yarim"; boshqa kasr sonlar tegilmaydi
const cardinal = (n) => (/^\d+[.,]5$/.test(n) ? `${numberToUz(parseInt(n, 10))} yarim` : numberToUz(Number(n)));

/** Ekrandagi matn → ovoz chiqarib o'qiladigan matn (raqamlar so'z bilan). */
export function toSpeech(text) {
  return String(text || '')
    .replace(/[*_`#]/g, '')
    .replace(/\s*\([A-Z]{2,4}\)/g, '') // (NT), (KTG) — yonida to'liq nomi bor
    .replace(/°C/g, ' daraja')
    .replace(/(\d)\s*%(?: (?=ga\b|dan\b))?/g, '$1 foiz')
    .replace(/([a-z])\/([a-z])/g, '$1 yoki $2')
    .replace(/(\d)\s*l\b(?=[\s).,])/g, '$1 litr')
    .replace(/\b(\d+)-(?= va )/g, (_, n) => ordinal(n))
    .replace(/\b(\d+)-(?=[a-z])/g, (_, n) => `${ordinal(n)} `)
    .replace(/\b(\d+(?:[.,]5)?)\s*[–-]\s*(\d+(?:[.,]5)?)\b/g, (_, a, b) => `${cardinal(a)}-${cardinal(b)}`)
    .replace(/\b(\d+) (dan|ga|da)\b/g, (_, n, s) => `${numberToUz(Number(n))}${s}`)
    .replace(/\b\d+[.,]5\b/g, (n) => cardinal(n))
    .replace(/\b(\d{1,3})\b(?![.,]\d)/g, (_, n) => numberToUz(Number(n)) || 'nol')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/(^|[.!?] )([a-z])/g, (_, a, b) => a + b.toUpperCase());
}

export const clipId = (text) => crypto.createHash('sha1').update(toSpeech(text)).digest('hex').slice(0, 16);

const file = (id, dir) => path.join(dir, `${id}.mp3`);

/** @returns {Promise<string|null>} matn uchun tayyor ovoz bo'lsa — uning id'si */
export async function findClip(text, dir = DIR) {
  if (!text) return null;
  const id = clipId(text);
  return fs.access(file(id, dir)).then(() => id, () => null);
}

export function readClip(id, dir = DIR) {
  if (!/^[0-9a-f]{16}$/.test(String(id))) return Promise.resolve(null);
  return fs.readFile(file(id, dir)).catch(() => null);
}
