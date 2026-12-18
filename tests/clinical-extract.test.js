import { describe, it, expect } from 'vitest';
import { normalizeUzbekNumbers as N } from '../ai/core/uz-numbers.js';
import { extractBP, extractLMP, extractGestWeeks, applyExact, groundNumbers, stripExampleValues, toText, groundMedicines, decideNextStep, extractDosedDrugs, scrubUngrounded, anchoredDiagnosis, extractVitals, applyVitals } from '../ai/core/clinical-extract.js';

const today = new Date(Date.UTC(2026, 11, 17));

describe('extractBP', () => {
  it.each([
    ['Qon bosimi bir yuz yigirma sakkizga seksen', '128/80'],
    ['bosim bir yuz oltmish ga yuz', '160/100'],
    ['bosim bir yuz yigirma ga yetmish besh', '120/75'],
    ['bosim 110/70, allergiya yo\'q', '110/70'],
  ])('%s -> %s', (s, e) => expect(extractBP(N(s))).toBe(e));
  it('mantiqsiz yoki yo\'q bo\'lsa null', () => {
    expect(extractBP('bosim 80 ga 120')).toBeNull();
    expect(extractBP('harorat 38.5')).toBeNull();
  });
});

describe('extractLMP', () => {
  it.each([
    ['so\'nggi hayz yigirma oktyabr', '2026-10-20'],
    ['hayz o\'n beshinchi noyabr', '2026-11-15'],
    ['hayz oxirgi marta o\'n sakkizinchi aprel', '2026-04-18'],
    ['Hayz uchinchi dekabr', '2026-12-03'],
    ['hayz 12.09.2025', '2025-09-12'],
  ])('%s -> %s', (s, e) => expect(extractLMP(N(s), today)).toBe(e));
  it('kelajakdagi sana o\'tgan yilga olinadi', () => {
    expect(extractLMP('hayz 20 dekabr', today)).toBe('2025-12-20');
  });
  it('sana yo\'q yoki noto\'g\'ri bo\'lsa null', () => {
    expect(extractLMP('hayz muntazam', today)).toBeNull();
    expect(extractLMP('hayz 31 noyabr', today)).toBeNull();
  });
});

describe('extractGestWeeks', () => {
  it.each([
    ['homiladorlik o\'n ikki hafta', 12],
    ['Homiladorlik o\'ttiz to\'rt hafta, bosim', 34],
    ['yigirma sakkiz haftalik homilador', 28],
  ])('%s -> %s', (s, e) => expect(extractGestWeeks(N(s))).toBe(e));
  it('hafta aytilmasa null', () => expect(extractGestWeeks('homilador emas')).toBeNull());
});

describe('applyExact', () => {
  it('model xatosini qoida qiymati bilan almashtiradi', () => {
    const r = applyExact({ bp: '195/85', lmp: '2026-10-30', pregnancy_weeks: '4', diagnosis: 'x' },
      N('bosim bir yuz oltmish ga yuz, hayz yigirma oktyabr, homiladorlik o\'ttiz to\'rt hafta'), today);
    expect(r.fields).toMatchObject({ bp: '160/100', lmp: '2026-10-20', pregnancy_weeks: '34', diagnosis: 'x' });
    expect(r.verified).toEqual(['bp', 'lmp', 'pregnancy_weeks']);
  });
  it('matnda yo\'q qiymatni (to\'qilgan) bo\'shatadi', () => {
    const r = applyExact({ bp: '120/80', lmp: '2026-01-01' }, 'shikoyat yo\'q', today);
    expect(r.fields).toEqual({ bp: '', lmp: '' });
    expect(r.cleared).toEqual(['bp', 'lmp']);
  });
  it('shablonda bo\'lmagan kalitga tegmaydi', () => {
    expect(applyExact({ diagnosis: 'a' }, 'bosim 120/80', today).fields).toEqual({ diagnosis: 'a' });
  });
});

describe('groundNumbers', () => {
  const text = N("endometriy to'qqiz millimetr, o'ng tuxumdonda yetti ta follikul");
  it('diktantda bor raqamni saqlaydi, yo\'qini bo\'shatadi', () => {
    const cleared = [];
    const r = groundNumbers({ endometrium: '9 mm', size: '52x38x45 mm', right: '7 ta follikul', structure: 'Bir jinsli' }, text, 'uterus', cleared);
    expect(r.value.endometrium).toBe('9 mm');
    expect(r.value.right).toBe('7 ta follikul');
    expect(r.value.size).toBe('');
    expect(r.value.structure).toBe('Bir jinsli'); // raqamsiz matn tegilmaydi
    expect(cleared).toEqual(['uterus.size']);
  });
  it('oddiy matn qiymatini tekshiradi', () => {
    expect(groundNumbers('28 kun', 'sikl yigirma sakkiz kun'.replace('yigirma sakkiz', '28'), 'cycle').value).toBe('28 kun');
    expect(groundNumbers('28 kun', 'sikl muntazam', 'cycle').value).toBe('');
  });
});

describe('stripExampleValues', () => {
  it('JSON misol qiymatlarini bo\'shatadi, kalitlarni qoldiradi', () => {
    const out = stripExampleValues('- cycle: {"davomiyligi":"28 kun","muntazamligi":"muntazam"}\n{"a":"...","b":{"c":"52x38 mm"}}');
    expect(out).toBe('- cycle: {"davomiyligi":"","muntazamligi":""}\n{"a":"","b":{"c":""}}');
  });
  it('tavsif qatorlariga tegmaydi', () => {
    const line = "- complaints: Shikoyatlar (og'riq, qon aralashishi)";
    expect(stripExampleValues(line)).toBe(line);
  });
});

describe('toText / groundMedicines', () => {
  it('obyekt va massivni o\'qiladigan matn qiladi', () => {
    expect(toText([{ name: 'Seftriakson', dose: '1 gramm' }, { name: 'Lidokain', dose: '', duration: '3 kun' }]))
      .toBe('Seftriakson 1 gramm; Lidokain 3 kun');
    expect(toText('Folat kislota')).toBe('Folat kislota');
    expect(toText(null)).toBe('');
    expect(toText({ a: 1 })).not.toContain('[object');
  });
  it('diktantda aytilmagan dorini tashlaydi', () => {
    const txt = "Klostilbegit ellik milligramm buyuraman";
    const r = groundMedicines([{ name: 'Klostilbegit', dose: '50 mg' }, { name: 'Paratsetamol' }], txt);
    expect(r.map((x) => x.name)).toEqual(['Klostilbegit']);
    expect(groundMedicines('x', txt)).toEqual([]);
  });
});

describe('decideNextStep', () => {
  it.each([
    ["Bemor statsionarga yotqiziladi, operatsiya", 'admission'],
    ["Ko'p suyuqlik ichsin. Tahlillar: umumiy siydik tahlili", 'labs'],
    ["Surtma va umumiy qon tahlili topshirsin", 'labs'],
    ["Uyga qo'yib yuboriladi", 'home'],
    ["Ovulyatsiya nazorati uchun UZI", null],
    ["Ikki haftadan keyin kelsin", null],
    ["Umumiy siydik tahlilida leykotsit qirq ellik ko'rish maydonida", null],
  ])('%s -> %s', (t, exp) => expect(decideNextStep(N(t))).toBe(exp));
  it('yotqizish tahlildan ustun', () => {
    expect(decideNextStep('tahlil topshirsin, yotqiziladi')).toBe('admission');
  });
});

describe('extractDosedDrugs', () => {
  it('doza bilan aytilgan dorilarni topadi', () => {
    const t = N("Klostilbegit ellik milligramm hayzning beshinchi kunidan. Folat kislota to'rt yuz mikrogramm buyuraman. Seftriakson bir gramm.");
    const r = extractDosedDrugs(t);
    expect(r.join('|')).toContain('Klostilbegit 50 milligramm');
    expect(r.join('|')).toContain('Folat kislota 400 mikrogramm');
    expect(r.join('|')).toContain('Seftriakson 1 gramm');
  });
  it('dorisiz matnda bo\'sh', () => {
    expect(extractDosedDrugs(N("Bemor yigirma sakkiz yoshda, bosim 130/85"))).toEqual([]);
  });
});

describe('scrubUngrounded / anchoredDiagnosis', () => {
  const tr = N("tashxis preeklampsiya yengil statsionarga yotqiziladi nifedipin o'n milligramm");
  it('diktantda yo\'q so\'zlarni olib tashlaydi', () => {
    expect(scrubUngrounded("Nifedipin 10 milligramm faqat qanday vaqt dozalib bo'lganiga o'xshash", tr)).toBe('Nifedipin 10 milligramm');
    expect(scrubUngrounded('Nifedipin 20 milligramm', tr)).toBe('Nifedipin milligramm');
  });
  it('tashxis iborasini diktantdan oladi, dori nomida to\'xtaydi', () => {
    const t = N("endometriy o'n sakkiz millimetr tashxis bachadon disfunktsional qon ketishi tranexam kislota besh yuz milligramm kuniga uch mahal");
    expect(anchoredDiagnosis(t, extractDosedDrugs(t))).toBe('bachadon disfunktsional qon ketishi');
  });
  it('nuqtada to\'xtaydi, "tashxis" bo\'lmasa bo\'sh', () => {
    expect(anchoredDiagnosis("Tashxis: o'tkir appenditsit. Bemor yotqiziladi", [])).toBe("o'tkir appenditsit");
    expect(anchoredDiagnosis('dumba sohasida abssess', [])).toBe('');
  });
});

describe('extractVitals (obhod / hamshira)', () => {
  it('og\'zaki sonlarni to\'g\'ri o\'qiydi', () => {
    const t = N("Harorat o'ttiz olti butun olti, puls to'qson ikki, nafas soni yigirma, qon bosimi bir yuz yigirma sakkizga seksen, saturatsiya to'qson sakkiz foiz");
    expect(extractVitals(t)).toEqual({ temperature: 36.6, pulse: 92, respiration: 20, saturation: 98, blood_pressure: '128/80' });
  });
  it('raqamli matn va AD / SpO2', () => {
    expect(extractVitals('Harorat 38,2 puls 104 AD 140/90 SpO2 94 nafas soni 22'))
      .toEqual({ temperature: 38.2, pulse: 104, respiration: 22, saturation: 94, blood_pressure: '140/90' });
  });
  it('ko\'rsatkich aytilmasa bo\'sh obyekt', () => {
    expect(extractVitals("Bemor shikoyat qilmayapti, ahvoli qoniqarli")).toEqual({});
  });
  it('mantiqsiz qiymat qabul qilinmaydi', () => {
    expect(extractVitals('harorat 3 puls 400')).toEqual({});
  });
  it('ikki ma\'noli ketma-ket sonlar o\'tkazib yuboriladi', () => {
    expect(extractVitals('nafas soni 8 20').respiration).toBeUndefined();
  });
});

describe('applyVitals', () => {
  it('qoida qiymati model qiymatidan ustun', () => {
    const r = applyVitals({ temperature: 39, pulse: 80 }, 'harorat 36.6 puls 80');
    expect(r.fields.temperature).toBe(36.6);
    expect(r.verified).toEqual(['temperature', 'pulse']);
  });
  it('diktantda yo\'q raqamni model to\'qisa tozalanadi', () => {
    const r = applyVitals({ blood_pressure: '120/80', saturation: 97 }, 'bemor tinch, shikoyat yo\'q');
    expect(r.fields.blood_pressure).toBeNull();
    expect(r.fields.saturation).toBeNull();
    expect(r.cleared).toEqual(['saturation', 'blood_pressure']);
  });
  it('null va bo\'sh qiymatlar tegilmaydi', () => {
    const r = applyVitals({ temperature: null, pulse: '' }, 'hech narsa');
    expect(r.cleared).toEqual([]);
  });
});
