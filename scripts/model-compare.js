#!/usr/bin/env node
// Lokal modellarni diktantdan maydon ajratish bo'yicha taqqoslaydi.
// Ishlatish: node scripts/model-compare.js qwen2.5:7b qwen3:8b gemma3:4b
// Muhit: OLLAMA_URL (sukut http://localhost:11434), DATA=boshqa.json
// Faqat Ollama'ga so'rov yuboradi, bazaga tegmaydi. Shaxsiy ma'lumotli matn kiritmang.
import fs from 'node:fs';

const URL_ = process.env.OLLAMA_URL || 'http://localhost:11434';
const DATA = process.env.DATA || new URL('./model-compare-data.json', import.meta.url);
const cases = JSON.parse(fs.readFileSync(DATA, 'utf8'));
const models = process.argv.slice(2);
if (!models.length) { console.error('Model nomlarini bering'); process.exit(1); }

let normalize = (s) => s;
let applyExact = null;
try { ({ normalizeUzbekNumbers: normalize } = await import('../ai/core/uz-numbers.js')); } catch { /* #26 hali yo'q */ }
try { ({ applyExact } = await import('../ai/core/clinical-extract.js')); } catch { /* qoidalar hali yo'q */ }
const USE_EXACT = applyExact && process.env.EXACT !== '0';

const SYSTEM =
  "Siz shifokor yordamchisisiz. Diktantdan maydonlarni ajrating va FAQAT JSON qaytaring:\n" +
  '{"bp":"qon bosimi 120/80 ko\'rinishida","lmp":"oxirgi hayz sanasi YYYY-MM-DD","allergy":"allergiya nomi","weeks":homiladorlik haftasi(son),"diagnosis":"tashxis","medicines":"dorilar"}\n' +
  "Bugun 2026-12-17. Sonlarni RAQAMda yozing. Diktantda aytilmagan maydonni bo'sh (\"\" yoki null) qoldiring, O'YLAB TOPMANG. " +
  "Allergiya yo'q desa \"\" yozing.";

async function ask(model, text) {
  const t0 = Date.now();
  const body = { model, stream: false, think: false, format: 'json', options: { temperature: 0 },
    messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: normalize(text) }] };
  const r = await fetch(`${URL_}/api/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json();
  let out = {};
  try { out = JSON.parse(j.message?.content || '{}'); } catch { /* bo'sh */ }
  if (USE_EXACT) {
    const ex = applyExact({ bp: out.bp, lmp: out.lmp, pregnancy_weeks: out.weeks }, normalize(text), new Date('2026-12-17'));
    out.bp = ex.fields.bp; out.lmp = ex.fields.lmp; out.weeks = ex.fields.pregnancy_weeks;
  }
  return { out, ms: Date.now() - t0 };
}

const has = (v, kw) => String(v ?? '').toLowerCase().includes(kw.toLowerCase());
function score(out, e) {
  const r = {};
  r.bp = String(out.bp ?? '').replace(/\s/g, '') === e.bp || (!e.bp && !out.bp);
  r.lmp = (out.lmp || '') === e.lmp || (!e.lmp && !out.lmp);
  r.allergy = e.allergy ? has(out.allergy, e.allergy.slice(0, 6)) : !String(out.allergy || '').trim();
  r.weeks = (out.weeks ?? null) === e.weeks || Number(out.weeks) === e.weeks || (e.weeks === null && !out.weeks);
  r.diagnosis = has(out.diagnosis, e.diagnosis.slice(0, 7));
  r.medicines = e.medicines ? has(out.medicines, e.medicines.slice(0, 6)) : !String(out.medicines || '').trim();
  return r;
}

for (const model of models) {
  await ask(model, 'salom bu isitish so\'rovi'); // modelni xotiraga yuklash (vaqtga kirmaydi)
  const tot = {}; let ms = 0, n = 0;
  for (const c of cases) {
    const { out, ms: t } = await ask(model, c.text);
    ms += t; n++;
    const s = score(out, c.expect);
    for (const [k, v] of Object.entries(s)) tot[k] = (tot[k] || 0) + (v ? 1 : 0);
    if (process.env.VERBOSE) console.log(model, JSON.stringify(out), JSON.stringify(s));
  }
  const sum = Object.values(tot).reduce((a, b) => a + b, 0), max = n * Object.keys(tot).length;
  console.log(`\n== ${model}${USE_EXACT ? ' (+qoidalar)' : ''}: ${sum}/${max} (${Math.round((100 * sum) / max)}%), o'rtacha ${(ms / n / 1000).toFixed(1)} s`);
  console.log(Object.entries(tot).map(([k, v]) => `${k} ${v}/${n}`).join('  '));
}
