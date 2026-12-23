// 3-bosqich: bo'limlarni sarlavha bo'yicha taqsimlash va epid savollari. Diktantlar o'ylab topilgan.
import { describe, it, expect } from 'vitest';
import { parseSection, sanitizeSection, confirmError } from '../ai/protocols/form003-fields.js';

describe('birlamchi ko\'rik', () => {
  it("har sarlavha o'z maydoniga so'zma-so'z", () => {
    const d = parseSection('intake', "Bemor o'zi yurib keldi. Shikoyati: qorin pastida og'riq. Og'riq xususiyati tortuvchi. " +
      "Anamnez morbi: ikki kundan beri. Anamnez vitae: allergiya yo'q. Status praesens: ahvoli o'rtacha. " +
      "Status localis: qorin yumshoq. Taxminiy tashxis: homiladorlik 38 hafta.");
    expect(d).toMatchObject({
      brought_by: 'ozi_kelgan', complaint_pain: "qorin pastida og'riq", complaint_pain_character: 'tortuvchi',
      anamnesis_morbi: 'ikki kundan beri', anamnesis_vitae: "allergiya yo'q", status_praesens: "ahvoli o'rtacha",
      status_localis: 'qorin yumshoq', preliminary_diagnosis: 'homiladorlik 38 hafta',
    });
    expect(d.unassigned).toBe("Bemor o'zi yurib keldi.");
  });
  it('vergul bilan aytilgan sarlavha va "umumiy ahvoli" matnda qoladi', () => {
    const d = parseSection('intake', "Shikoyati bosh og'rig'i, umumiy ahvoli qoniqarli, tashxis gipertenziya");
    expect(d.complaint_pain).toBe("bosh og'rig'i");
    expect(d.status_praesens).toBe('umumiy ahvoli qoniqarli');
    expect(d.preliminary_diagnosis).toBe('gipertenziya');
  });
  it('ruscha sarlavhalar', () => {
    const d = parseSection('intake', 'Жалобы на боли внизу живота. Анамнез заболевания: два дня. Диагноз: беременность');
    expect(d).toMatchObject({ complaint_pain: 'боли внизу живота', anamnesis_morbi: 'два дня', preliminary_diagnosis: 'беременность' });
  });
  it('sarlavhasiz matn hech qaysi maydonga qo\'yilmaydi va bo\'sh hisoblanadi', () => {
    const d = parseSection('intake', 'Bugun havo yaxshi');
    expect(d.unassigned).toBe('Bugun havo yaxshi');
    expect(confirmError('intake', d)).toMatch(/bo'sh/);
  });
});

describe('epid-anamnez', () => {
  const ALL = "Kontakt bo'lmagan. Sayohatga bormagan. Kasalxonada yotgan 2024 yilda. Qon quyilmagan. " +
    "Operatsiya bo'lmagan. Ukol olmagan. Manikyur qildirgan.";
  it('har savol: ha / yo\'q va tafsilot', () => {
    const d = parseSection('epi', ALL);
    expect(d).toMatchObject({
      infection_contact: false, travel_last_month: false, had_hospitalization: true, had_transfusion: false,
      had_surgery_6mo: false, parenteral_procedures: false, cosmetic_services: true,
    });
    expect(d.hospitalization_details).toBe('Kasalxonada yotgan 2024 yilda');
    expect(confirmError('epi', d)).toBeNull();
  });
  it('aytilmagan savol "yo\'q" bo\'lmaydi va tasdiqlanmaydi', () => {
    const d = parseSection('epi', "Sayohatga bormagan.");
    expect(d.travel_last_month).toBe(false);
    expect(d.infection_contact).toBeNull();
    expect(confirmError('epi', d)).toMatch(/Javobsiz/);
  });
  it('ikki xil aytilsa javobsiz qoladi', () => {
    expect(parseSection('epi', "Qon quyilgan. Qon quyilmagan.").had_transfusion).toBeNull();
  });
  it('ruscha javoblar', () => {
    const d = parseSection('epi', 'Контакт отрицает. Переливания крови не было. Маникюр был.');
    expect(d).toMatchObject({ infection_contact: false, had_transfusion: false, cosmetic_services: true });
  });
  it('mijozdan kelgan "false" matni javob hisoblanmaydi', () => {
    expect(sanitizeSection('epi', { infection_contact: 'false' }).infection_contact).toBeNull();
  });
});

describe("shifokor va bo'lim mudiri", () => {
  it("ginekologik ko'rik bandlari va tashxis asosi adashmaydi", () => {
    const d = parseSection('doctor_exam', "Status genitalis: me'yorda. Ko'zguda: shilliq pushti. Bimanual: bachadon kattalashgan. " +
      "Klinik tashxis: mioma. Tashxis asosi: UZI xulosasi. Anesteziya rejasi: spinal.");
    expect(d).toMatchObject({
      status_genitalis: "me'yorda", speculum: 'shilliq pushti', vaginal_exam: 'bachadon kattalashgan',
      clinical_diagnosis: 'mioma', diagnosis_basis: 'UZI xulosasi', anesthesia_plan: 'spinal',
    });
  });
  it('"tashxisi" shakli ham sarlavha, "tashxisi asosi" alohida', () => {
    const d = parseSection('doctor_exam', 'Bimanual: bachadon kattalashgan. Klinik tashxisi: mioma. Tashxisi asosi: UZI.');
    expect(d).toMatchObject({ vaginal_exam: 'bachadon kattalashgan', clinical_diagnosis: 'mioma', diagnosis_basis: 'UZI' });
    expect(parseSection('intake', 'Taxminiy tashxisi: mioma').preliminary_diagnosis).toBe('mioma');
  });
  it("sarlavhasiz reja ham davolash rejasiga tushadi", () => {
    expect(parseSection('head_review', 'Kuzatuv davom ettirilsin').treatment_plan).toBe('Kuzatuv davom ettirilsin');
  });
});
