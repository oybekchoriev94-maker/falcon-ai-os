import { describe, it, expect } from 'vitest';
import { isStructuredResult, hasContent, groundScribeResult, groundingWarnings } from '../backend/services/scribe-guard.js';

// Jonli sinovdan (2026-12): sintetik diktantlar va modelning haqiqiy to'qima javoblari
const T_COMPLAINT = "Bemor shikoyati. 2 kundan beri qorin og'rig'i, ko'ngil aynishi. Harorat 37.8. Qon bosimi 130 ga 85. Puls 92.";
const T_MEDS = "Dori. Amoksitsillin 500 mg, kuniga 3 mahal, 7 kun. Paratsetamol kerak bo'lsa ichsin.";

describe('isStructuredResult / hasContent', () => {
  it('matn va xato rad etiladi', () => {
    expect(isStructuredResult("Iltimos, ko'ra qilib yuboring...")).toBe(false);
    expect(isStructuredResult({ error: 'Cloud LLM xatosi' })).toBe(false);
    expect(isStructuredResult(null)).toBe(false);
    expect(isStructuredResult([])).toBe(false);
    expect(isStructuredResult({})).toBe(false);
    expect(isStructuredResult({ complaints: 'x' })).toBe(true);
  });
  it("faqat bemor ismi bor natija — mazmunsiz", () => {
    expect(hasContent({ patient_name: 'A', complaints: '', diagnosis: null })).toBe(false);
    expect(hasContent({ patient_name: '', complaints: 'qorin og\'rig\'i' })).toBe(true);
  });
});

describe('groundScribeResult — to\'qima maydonlar olib tashlanadi', () => {
  it('shikoyat diktanti: to\'qilgan ism, tashxis, dori va reja bo\'shatiladi', () => {
    const model = {
      patient_name: 'Bekzod',
      complaints: "2 kundan beri qorin og'rig'i, ko'ngil aynishi",
      anamnesis: 'Harorat 37.8, Qon bosimi 130 ga 85, Puls 92',
      objective_exam: { lungs: "Qorin og'rig'i", heart: "Ko'ngil aynishi", tongue: '', skin: '' },
      diagnosis: 'Fever (ICD-10: B96.2)',
      treatment_plan: "Obbolish, qon o'ziniy bo'lishni ta'minlash",
      medicines: 'Paracetamol 500 mg, 3 marta kuni, 1-2 soat gapida',
    };
    const { data, removed } = groundScribeResult(model, T_COMPLAINT);
    expect(data.patient_name).toBe('');
    expect(data.diagnosis).toBe('');
    expect(data.treatment_plan).toBe('');
    expect(data.medicines).toBe('');
    // diktantdagi narsalar saqlanadi
    expect(data.complaints).toContain('qorin');
    expect(data.anamnesis).toContain('37.8');
    expect(data.anamnesis).toContain('130');
    expect(removed).toEqual(expect.arrayContaining(['patient_name', 'diagnosis', 'treatment_plan', 'medicines']));
  });

  it("dori diktanti, UZI shablon: to'qilgan o'lchamlar va ism 'Dori' olib tashlanadi", () => {
    const model = {
      patient_name: 'Dori',
      organ: "jigar, o't pufagi, taloq, buyraklar, qalqonsimon bez va h.k.",
      findings: 'kontur, exogenlik, ekojenlik, tugunlar, kistalar',
      measurements: { 'jigar uzunligi': '150 mm', 'o\'ng buyrak': '100x45 mm' },
      conclusion: "Jigar uzunligi 150 mm, qalinligi 120 mm",
    };
    const { data } = groundScribeResult(model, T_MEDS);
    expect(data.patient_name).toBe('');
    expect(data.organ).toBe('');
    expect(data.findings).toBe('');
    expect(data.measurements['jigar uzunligi']).toBe('');
    expect(data.conclusion).toBe('');
    expect(hasContent(data)).toBe(false);
  });

  it('haqiqiy dori va doza saqlanadi, aytilmagan dori olib tashlanadi', () => {
    const model = {
      patient_name: '',
      medicines: 'Amoxicillin 500 mg, kuniga 3 mahal, 7 kun; Ibuprofen 400 mg',
      medications: [
        { name: 'Amoxicillin', dose: '500 mg', frequency: 'kuniga 3 mahal' },
        { name: 'Ibuprofen', dose: '400 mg', frequency: '' },
        { name: 'Paratsetamol', dose: '', frequency: "kerak bo'lsa" },
      ],
    };
    const { data, removed } = groundScribeResult(model, T_MEDS);
    expect(data.medicines).toContain('Amoxicillin');
    expect(data.medicines).not.toContain('Ibuprofen');
    expect(data.medications.map((m) => m.name)).toEqual(['Amoxicillin', 'Paratsetamol']);
    expect(removed).toEqual(expect.arrayContaining(['medicines', 'medications']));
  });

  it('diktantda aytilgan tashxis (imlo farqi bilan) saqlanadi', () => {
    const t = "Tashxis: o'tkir appenditsit. Ultratovush tekshiruvi va umumiy qon tahlili buyuraman. Gemoglobin 118.";
    const { data } = groundScribeResult({ diagnosis: "O'tkir appenditsit (K35)", recommendations: 'Ultratovush tekshiruvi, umumiy qon tahlili', hemoglobin: '118' }, t);
    expect(data.diagnosis).toContain('appenditsit');
    expect(data.recommendations).toContain('Ultratovush');
    expect(data.hemoglobin).toBe('118');
  });

  it("so'z bilan aytilgan sonlar ITN orqali tasdiqlanadi", () => {
    const { data } = groundScribeResult({ blood_pressure: '130/85', pulse: '92' }, 'Qon bosimi bir yuz o\'ttiz ga sakson besh, puls to\'qson ikki');
    expect(data.blood_pressure).toBe('130/85');
    expect(data.pulse).toBe('92');
  });

  it("ruscha diktant: o'zbekcha tarjima maydonlari so'z mosligi bilan bo'shatilmaydi, to'qilgan raqam bo'shatiladi", () => {
    const t = 'Давление 130 на 85, пульс 92. Диагноз гипертоническая болезнь.';
    const { data } = groundScribeResult({ blood_pressure: '130/85', diagnosis: 'Gipertoniya kasalligi', pulse: '120' }, t);
    expect(data.blood_pressure).toBe('130/85');
    expect(data.diagnosis).toBe('Gipertoniya kasalligi');
    expect(data.pulse).toBe('');
  });

  it('medication_check modeldan kelsa ishonilmaydi', () => {
    const { data } = groundScribeResult({ complaints: "qorin og'rig'i", medication_check: [{ name: 'X' }] }, T_COMPLAINT);
    expect(data.medication_check).toBeUndefined();
  });

  it('asl obyekt o\'zgarmaydi', () => {
    const model = { patient_name: 'Bekzod', diagnosis: 'Fever' };
    groundScribeResult(model, T_COMPLAINT);
    expect(model.patient_name).toBe('Bekzod');
  });
});

describe('groundingWarnings', () => {
  it("bo'sh ro'yxat — ogohlantirish yo'q", () => { expect(groundingWarnings([])).toEqual([]); });
  it("maydon nomlari bir martadan ko'rsatiladi", () => {
    const w = groundingWarnings(['diagnosis', 'measurements.jigar', 'measurements.buyrak']);
    expect(w).toHaveLength(1);
    expect(w[0]).toContain('diagnosis');
    expect(w[0]).toContain('measurements');
  });
});
