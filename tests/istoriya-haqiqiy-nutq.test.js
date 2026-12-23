// Shifokorlarning haqiqiy gapirish uslubi (gaplar O'YLAB TOPILGAN — bemor ma'lumoti emas).
import { describe, it, expect } from 'vitest';
import { extractVitals, extractBP, applyVitals } from '../ai/core/clinical-extract.js';
import { fillSpokenFacts } from '../backend/services/scribe-guard.js';
import { parseSection, publicFields } from '../ai/protocols/form003-fields.js';

describe("puls va bosim: noto'g'ri raqam puls bo'lib yozilmasin", () => {
  it('homila yurak urishi ona pulsi emas; "tomir urishi" — ona pulsi', () => {
    const v = extractVitals("Tomir urishi 76 ta. Homilaning joylashuvi bo'ylama, yurak urishi 142 ta.");
    expect(v.pulse).toBe(76);
  });

  it('faqat homila yurak urishi aytilsa puls bo\'sh qoladi', () => {
    expect(extractVitals("Homila bo'ylama. Yurak urishi 142 ta.").pulse).toBeUndefined();
    expect(extractVitals('Homila pulsi 142.').pulse).toBeUndefined();
  });

  it('"homiladorlik" so\'zi ona pulsini yashirmaydi', () => {
    expect(extractVitals('Homiladorlik 30 haftalik, yurak urishi 88.').pulse).toBe(88);
  });

  it('bosim raqami puls bo\'lib olinmaydi', () => {
    const v = extractVitals('Артериальное давление пульс 110 на 70 на обеих руках пульс 68.');
    expect(v).toMatchObject({ pulse: 68, blood_pressure: '110/70' });
    expect(extractVitals('Puls 110 ga 70.').pulse).toBeUndefined();
  });

  it('"arterial davleniyasi" o\'qiladi', () => {
    expect(extractBP("Arterial davleniyasi, o'ng qo'li 112 ga 74")).toBe('112/74');
  });
});

describe('sarlavhalar', () => {
  const uz = "Dorilarga allergiyasi yo'q. Manzili Namuna ko'chasi. Telefon nomeri yo'q. "
    + 'Arterial davleniyasi 112 ga 74. Tomir urishi 76 ta. Temperaturasi 36.5. '
    + "Ikkinchi homiladorligi birinchi tug'rug'i. Oxirgi hayzi 3-may. "
    + "Homilaning joylashuvi bo'ylama, yurak urishi 142 ta.";

  it("o'zbekcha qabul diktanti maydonlarga bo'linadi", () => {
    const d = parseSection('intake', uz);
    expect(d.anamnesis_vitae).toMatch(/allergiyasi yo'q/i);
    expect(d.status_praesens).toMatch(/112 ga 74.*76 ta.*36\.5/);
    expect(d.anamnesis_morbi).toMatch(/homiladorligi.*hayzi/);
    expect(d.status_localis).toMatch(/bo'ylama.*142/);
  });

  it('manzil va telefon tibbiy maydonga tushmaydi', () => {
    const d = parseSection('intake', uz);
    expect(d.unassigned).toMatch(/Namuna.*Telefon/s);
    for (const f of publicFields('intake')) expect(String(d[f.key])).not.toMatch(/Namuna|Telefon/);
  });

  it('"другие жалобы не предъявляет" — sarlavha emas', () => {
    const d = parseSection('intake', 'Жалобы на тошноту. Отёков нет, другие жалобы не предъявляет. Матка в тонусе.');
    expect(d.complaint_other).toBe('');
    expect(d.complaint_pain).toMatch(/тошноту.*не предъявляет/);
  });

  it('"Вагинальный статус" — qin orqali ko\'rik', () => {
    const d = parseSection('doctor_exam', 'Жалобы на боли. Вагинальный статус: шейка укорочена.');
    expect(d.vaginal_exam).toMatch(/шейка укорочена/);
  });
});

describe('homila yurak urishi modeldan ham ona pulsi bo\'lib o\'tmaydi', () => {
  const fetal = "Homila bo'ylama. Yurak urishi 142 ta.";

  it('obhod: model aytgan puls bo\'shatiladi', () => {
    expect(applyVitals({ pulse: 142 }, fetal).fields.pulse).toBeNull();
  });

  it('scribe: model aytgan puls bo\'shatiladi', () => {
    expect(fillSpokenFacts({ pulse: '142' }, fetal).pulse).toBe('');
  });

  it('ona pulsi aytilgan bo\'lsa o\'sha qoladi', () => {
    expect(applyVitals({ pulse: 142 }, `Tomir urishi 76. ${fetal}`).fields.pulse).toBe(76);
  });
});
