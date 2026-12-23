// Navbat e'lonlarini oldindan tayyorlaydi. Bir marta ishga tushiriladi; uzilsa, qayta
// ishga tushirilganda tayyorlari o'tkazib yuboriladi.
//
//   docker compose exec -T app node scripts/tts-prepare-announcements.js
import { allClipNames, clipText, hasClip, saveClip } from '../backend/services/announce-clips.js';
import { isTtsEnabled, synthesize } from '../backend/services/tts-client.js';

if (!isTtsEnabled()) {
  console.error('TTS_URL bo\'sh — ovoz xizmati ulanmagan.');
  process.exit(1);
}

const names = allClipNames();
let failures = 0;
for (const [i, name] of names.entries()) {
  if (await hasClip(name)) continue;
  const started = Date.now();
  // Protsessorda sekin — jonli so'rovdagi 30 soniyadan ko'proq kutamiz
  const buf = await synthesize(clipText(name), { voice: process.env.TTS_VOICE || null, timeoutMs: 290_000 });
  const seconds = Math.round((Date.now() - started) / 1000);
  if (!buf) {
    console.error(`[${i + 1}/${names.length}] ${name}: tayyorlanmadi (${seconds} s)`);
    if (++failures >= 3) { console.error('Ketma-ket 3 ta xato — to\'xtatildi.'); process.exit(1); }
    continue;
  }
  failures = 0;
  await saveClip(name, buf);
  console.log(`[${i + 1}/${names.length}] ${name}: tayyor (${seconds} s)`);
}
console.log('Tugadi.');
