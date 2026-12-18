// collect.py natijasini baholaydi — ILOVANING O'Z qayta ishlash zanjiri bilan:
//   STT matni -> imlo tenglashtirish (ş->sh ...) -> ITN (so'z-sonlar -> raqam) -> solishtirish.
// Shunda har modelga adolatli: biri "to'qqiz yuz o'n bir" desa, ikkinchisi "911" desa — ikkalasi ham 911.
//
//   node scripts/stt-compare/score.mjs collected-uz.json [natija.md]
//   (ilova konteynerida:  docker compose exec -T app node scripts/stt-compare/score.mjs /tmp/collected-uz.json)
import fs from 'node:fs';
import { normalizeUzbekOrthography } from '../../ai/core/uz-orthography.js';
import { normalizeNumbersInText } from '../../backend/services/itn-normalizer.js';

const [, , inFile, outFile = 'natija.md'] = process.argv;
if (!inFile) { console.error('Ishlatish: node score.mjs collected.json [natija.md]'); process.exit(1); }
const data = JSON.parse(fs.readFileSync(inFile, 'utf8'));

const pipeline = (t) => normalizeNumbersInText(normalizeUzbekOrthography(t || ''));
const norm = (s) => s.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}\s']/gu, ' ').replace(/\s+/g, ' ').trim();

function edit(a, b) {
  if (!a.length) return b.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] !== b[j - 1])));
    prev = cur;
  }
  return prev[b.length];
}
const wer = (r, h) => { const R = norm(r).split(' ').filter(Boolean); return R.length ? edit(R, norm(h).split(' ').filter(Boolean)) / R.length : 0; };
const cer = (r, h) => { const R = [...norm(r)]; return R.length ? edit(R, [...norm(h)]) / R.length : 0; };
// Raqamlar: etalondagi har bir raqam ketma-ketligi (telefon, bosim, harorat...) javobda to'liq bormi
const digitsOf = (s) => (s.match(/\d+(?:[.,]\d+)?/g) || []).map((x) => x.replace(',', '.'));
function digitRecall(ref, hyp) {
  const want = digitsOf(ref); if (!want.length) return null;
  const have = digitsOf(hyp);
  const bag = [...have]; let ok = 0;
  for (const w of want) { const i = bag.indexOf(w); if (i >= 0) { ok++; bag.splice(i, 1); } }
  return { ok, total: want.length };
}

const names = data.endpoints;
const stat = Object.fromEntries(names.map((n) => [n, { wer: [], cer: [], secs: [], dOk: 0, dTot: 0, errs: 0 }]));
const lines = [`# STT solishtiruvi (${data.lang})`, '',
  `Tizimlar: ${names.map((n) => '`' + n + '`').join(', ')}. Matn ilovaning zanjiri bilan qayta ishlangan (imlo + ITN).`, ''];
const detail = [];

for (const [file, row] of Object.entries(data.files)) {
  detail.push(`### ${file}`, '');
  if (row.ref) detail.push('**Etalon:**', '', '> ' + row.ref.replace(/\n/g, ' '), '');
  for (const n of names) {
    const o = row.out[n];
    if (o.error) { stat[n].errs++; detail.push(`**${n}:** XATO — ${o.error}`, ''); continue; }
    const t = pipeline(o.text);
    stat[n].secs.push(o.sec);
    let extra = '';
    if (row.ref) {
      const w = wer(pipeline(row.ref), t), c = cer(pipeline(row.ref), t);
      stat[n].wer.push(w); stat[n].cer.push(c);
      const d = digitRecall(pipeline(row.ref), t);
      if (d) { stat[n].dOk += d.ok; stat[n].dTot += d.total; }
      extra = ` _(WER ${(w * 100).toFixed(0)}%${d ? `, raqam ${d.ok}/${d.total}` : ''})_`;
    }
    detail.push(`**${n}:**${extra}`, '', '> ' + (t || '_bo\'sh_'), '');
  }
}

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
lines.push('| Tizim | O\'rt. WER | O\'rt. CER | Raqamlar to\'g\'ri | O\'rt. vaqt/fayl | Xatolar |', '|---|---|---|---|---|---|');
for (const n of names) {
  const s = stat[n];
  lines.push(`| ${n} | ${s.wer.length ? (mean(s.wer) * 100).toFixed(1) + '%' : '—'} | ${s.cer.length ? (mean(s.cer) * 100).toFixed(1) + '%' : '—'} | ${s.dTot ? `${s.dOk}/${s.dTot} (${((s.dOk / s.dTot) * 100).toFixed(0)}%)` : '—'} | ${s.secs.length ? mean(s.secs).toFixed(1) + 's' : '—'} | ${s.errs} |`);
}
lines.push('', '> WER/CER va raqamlar faqat etalon (.txt) bor fayllar uchun hisoblanadi.', '', '## Matnlar', '', ...detail);
fs.writeFileSync(outFile, lines.join('\n'), 'utf8');
console.log(lines.slice(0, 12 + names.length).join('\n'));
console.log(`\nTo'liq hisobot: ${outFile}`);
