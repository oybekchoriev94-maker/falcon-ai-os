#!/usr/bin/env node
// Shifokor ovozli ko'rigi (visit-scribe) ni yo'nalishlar bo'yicha tekshiradi.
// Ishlatish (serverda): LOCAL_ONLY=true OLLAMA_MODEL=qwen2.5:7b node scripts/scribe-specialty-check.js
// VERBOSE=1 — to'liq natijani chiqaradi. Bazaga YOZMAYDI, faqat Ollama'ga so'raydi.
// Matnlar sintetik (haqiqiy bemor ma'lumoti yo'q).
import fs from 'node:fs';
import { handler } from '../ai/agents/visit-scribe.js';

const TODAY_NOTE = 'Sintetik diktantlar; "bugun" sanasi talab qilinmaydi.';

// expect.diag — tashxisda bo'lishi shart so'z; med — dori; field — yo'nalish maydoni (kalit: so'z);
// step — kutilgan next_step (null = aytilmagan, model taxmin qilmasligi kerak)
const BUILTIN = [
  { specialty: 'xirurg', name: 'xirurg: o\'tkir appenditsit',
    text: "Bemor qorin pastki o'ng tomonida og'riq, ko'ngil aynish, harorat o'ttiz sakkiz. Kecha boshlangan. Paypaslaganda o'ng yonbosh sohasida og'riq, Shetkin simptomi musbat. Tashxis: o'tkir appenditsit. Bemor statsionarga yotqiziladi, operatsiya rejalashtirilgan. Seftriakson bir gramm buyuraman.",
    expect: { diag: 'appenditsit', med: 'seftriakson', step: 'admission', field: ['local_status', 'yonbosh'] } },
  { specialty: 'xirurg', name: 'xirurg: yiringli yara, uyga',
    text: "Bemor chap bilak sohasida yara, uch kundan beri yiringlayapti. Yara atrofi qizargan. Tashxis: yiringli yara. Yara ochildi, tozalandi, bog'lam qo'yildi. Og'riqsizlantirish lidokain. Amoksiklav besh yuz milligramm kuniga ikki mahal, besh kun. Ikki kundan keyin bog'lamga kelsin. Uyga qo'yib yuboriladi.",
    expect: { diag: 'yiring', med: 'amoksiklav', step: 'home', field: ['anesthesia', 'lidokain'] } },
  { specialty: 'urolog', name: 'urolog: buyrak toshi',
    text: "Bemor bel sohasida o'ng tomonda o'tkir og'riq, siydikda qon aralashgan. UZI da o'ng buyrakda sakkiz millimetrli tosh, pielokalikoz kengaygan. Siydik pufagi normal. Tashxis: o'ng buyrak tosh kasalligi, buyrak sanchig'i. Drotaverin ikki millilitr mushak ichiga. Ko'p suyuqlik ichsin. Tahlillar: umumiy siydik tahlili, kreatinin.",
    expect: { diag: 'tosh', med: 'drotaverin', step: 'labs', field: ['kidneys', 'tosh'] } },
  { specialty: 'urolog', name: 'urolog: prostatit',
    text: "Bemor ellik besh yosh, tez-tez siydik qilish, kechasi uch marta turadi. Prostata bezi biroz kattalashgan, og'riqsiz. Tashxis: prostata giperplaziyasi. Tamsulozin nol nuqta to'rt milligramm kechasi. Uch oydan keyin nazoratga kelsin.",
    expect: { diag: 'prostata', med: 'tamsulozin', step: null, field: ['prostate', 'kattal'] } },
  { specialty: 'reproduktolog', name: 'reproduktolog: bepushtlik, stimulyatsiya',
    text: "Bemor o'ttiz ikki yosh, ikki yildan beri homilador bo'lmayapti. Hayz sikli yigirma sakkiz kun, muntazam. Oxirgi hayz o'n ikki kun oldin. AMH ikki nuqta to'rt, FSH olti nuqta ikki. Endometriy to'qqiz millimetr. O'ng tuxumdonda yetti ta antral follikul. Tashxis: birlamchi bepushtlik. Klostilbegit ellik milligramm hayzning beshinchi kunidan o'n kun. Ovulyatsiya nazorati uchun UZI.",
    expect: { diag: 'bepusht', med: 'klostilbegit', step: null, stepAlt: ['labs'], field: ['hormones', 'AMH'], forbid: ['120x38', '52x38', 'Bir jinsli', '18 mm'] } },
  { specialty: 'reproduktolog', name: 'reproduktolog: EKO tayyorgarlik',
    text: "EKO uchun kelgan bemor, uchinchi urinish. Estradiol ikki yuz o'n, endometriy o'n bir millimetr. Chap tuxumdonda dominant follikul yigirma ikki millimetr. Tashxis: EKO protokoli, triger kuni. Ovitrel buyuraman, o'ttiz olti soatdan keyin punksiya.",
    expect: { diag: 'EKO', med: 'ovitrel', step: null, field: ['ovaries', '22'], forbid: ['52x38', '2.4 ng', 'Bir jinsli', 'Hajmi 7'] } },
  { specialty: 'akusher-ginekolog', name: 'akusher-ginekolog: homiladorlik, bosim',
    text: "Bemor yigirma sakkiz yoshda, homiladorlik o'n ikki hafta. Qon bosimi bir yuz o'ttizga sakson besh. Penitsillinga allergiyasi bor. Tashxis: homiladorlik, toksikoz. Folat kislota to'rt yuz mikrogramm buyuraman. Ikki haftadan keyin kelsin.",
    expect: { diag: 'toksikoz', med: 'folat', step: null, field: ['allergy', 'penitsil'], forbid: ['G1', 'P0', '"muntazamligi":"muntazam"', '"hayz_kunlari":"5"'] } },
  { specialty: 'akusher-ginekolog', name: 'akusher-ginekolog: ginekologik, tahlil',
    text: "Bemor pastki qorinda og'riq, hayz kechikishi yo'q, oqmalar ko'p, qichishish. Ko'zguda bachadon bo'yni giperemiyalangan. Tashxis: servitsit. Surtma va umumiy qon tahlili topshirsin. Metronidazol besh yuz milligramm kuniga ikki mahal, yetti kun.",
    expect: { diag: 'servitsit', med: 'metronidazol', step: 'labs', field: ['gyn_history', ''] } },
];

// DATA=scripts/scribe-realistic-data.json — qo'shimcha, haqiqiyroq (so'zlashuv, rus aralash, tuzatib gapirish) diktantlar
const CASES = process.env.DATA ? JSON.parse(fs.readFileSync(process.env.DATA, 'utf8')) : BUILTIN;

const has = (v, kw) => !kw || String(typeof v === 'object' ? JSON.stringify(v) : v ?? '').toLowerCase().includes(String(kw).toLowerCase());

let ok = 0, max = 0, ms = 0;
console.log(TODAY_NOTE, 'Model:', process.env.OLLAMA_MODEL || 'qwen2.5:7b');
for (const c of CASES) {
  const t0 = Date.now();
  let r;
  try { r = await handler({ text: c.text, specialty: c.specialty }); } catch (e) { r = { error: e.message }; }
  const t = Date.now() - t0; ms += t;
  const f = r.fields || {}, sf = r.specialty_fields || {};
  const checks = {
    structured: !!r.structured,
    shablon: !!r.specialty,
    diagnosis: has(f.diagnosis || sf.diagnosis, c.expect.diag),
    medicines: has(f.medicines, c.expect.med),
    next_step: c.expect.step === null ? true : r.next_step === c.expect.step,
    maydon: has(sf[c.expect.field[0]], c.expect.field[1]),
    // dori aytilmagan diktantda dori to'qilmasin
    dori_yoq: c.expect.nomed ? !f.medicines : true,
    // ma'noli gap yo'q — hech narsa to'qilmasin
    bo_sh: c.expect.empty ? (!f.diagnosis && !f.medicines && !r.next_step) : true,
    // shablon misolidan ko'chirilgan (diktantda yo'q) qiymatlar bo'lmasin
    to_qilmagan: !(c.expect.forbid || []).some((x) => JSON.stringify(sf).includes(x)),
    // diktantda aytilmagan next_step o'ylab topilmasin
    next_step_taxmin: c.expect.step === null ? (!r.next_step || r.next_step === 'home' || (c.expect.stepAlt || []).includes(r.next_step)) : true,
  };
  for (const v of Object.values(checks)) { max++; if (v) ok++; }
  const bad = Object.entries(checks).filter(([, v]) => !v).map(([k]) => k);
  console.log(`${bad.length ? '✗' : '✓'} ${c.name} (${(t / 1000).toFixed(1)} s)${bad.length ? '  XATO: ' + bad.join(', ') : ''}`);
  if (process.env.VERBOSE || bad.length) {
    console.log('   shablon:', r.specialty, '| next_step:', r.next_step, '| tashxis:', JSON.stringify(f.diagnosis || sf.diagnosis || ''), '| dori:', JSON.stringify(f.medicines || sf.medicines || sf.plan || ''));
    console.log('   yo\'nalish maydonlari:', JSON.stringify(sf).slice(0, 400));
  }
}
console.log(`\nJami: ${ok}/${max} (${Math.round((100 * ok) / max)}%), o'rtacha ${(ms / CASES.length / 1000).toFixed(1)} s`);
