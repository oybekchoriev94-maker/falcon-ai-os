// "Istoriya" 2-bosqich: kundalik shabloni va qoralama -> tasdiqlash. Diktantlar o'ylab topilgan.
import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { parseKundalikChecks, extractExamText, sanitizeChecks, composeChecks, OBJECTIVE_KEYS } from '../ai/protocols/form003-sections.js';
import historyRoutes, { buildKundalikDraft } from '../backend/routes/history.js';
import { extractVitals } from '../ai/core/clinical-extract.js';
import { generateForm003Pdf } from '../backend/services/form003Generator.js';

const FULL = "Shikoyati darmonsizlik, bosh aylanishi. Umumiy ahvoli qoniqarli. Teri va shilliq qavatlari och pushti. " +
  "Qorni yumshoq, og'riqsiz. Ichak peristaltikasi eshitiladi. Jigar va taloq kattalashmagan. " +
  "Pasternatskiy simptomi manfiy. Ich kelishi yumshoq. Peshobi muntazam, mustaqil ravishda. " +
  "Jarohati toza, bitishi birlamchi, aseptik bog'lam qo'yildi. Harorati 36.6, qon bosimi 120/80, puls 78.";

describe('parseKundalikChecks', () => {
  it("to'liq obhod: har bir band o'z mavzusidan", () => {
    expect(parseKundalikChecks(FULL)).toEqual({
      complaint_list: ['darmonsizlik', 'bosh aylanishi'],
      general: 'qoniqarli', skin: 'och pushti', abdomen: ['yumshoq', "og'riqsiz"],
      peristalsis: 'eshitiladi', liver: 'kattalashmagan', pasternatsky: 'manfiy', stool: ['yumshoq'],
      urine: ['muntazam', 'mustaqil ravishda'], wound: ['toza', 'bitishi birlamchi', "aseptik bog'lam qo'yildi"],
    });
  });
  it('aytilmagan band belgilanmaydi', () => {
    expect(parseKundalikChecks("Umumiy ahvoli og'ir")).toEqual({ general: "og'ir" });
    expect(parseKundalikChecks('Bemor yaxshi uxladi')).toEqual({});
  });
  it("inkor qilingan variant belgilanmaydi", () => {
    expect(parseKundalikChecks("Shikoyati: qon ketishi yo'q, darmonsizlik")).toEqual({ complaint_list: ['darmonsizlik'] });
    expect(parseKundalikChecks('Jarohati yiringli emas, toza')).toEqual({ wound: ['toza'] });
  });
  it("o'ta og'ir va og'riq adashmaydi", () => {
    expect(parseKundalikChecks("Umumiy ahvoli o'ta og'ir")).toEqual({ general: "o'ta og'ir" });
    expect(parseKundalikChecks("Umumiy ahvoli qoniqarli, og'riq kamaygan")).toEqual({ general: 'qoniqarli' });
  });
  it("yakka tanlovda ikki xil aytilsa bo'sh qoladi", () => {
    expect(parseKundalikChecks('Pasternatskiy manfiy, musbat')).toEqual({});
  });
  it("STT apostrofni tushirsa ham ishlaydi", () => {
    expect(parseKundalikChecks('Qorni yumshoq, ogriqli')).toEqual({ abdomen: ['yumshoq', "og'riqli"] });
  });
});

describe('nafas soni va 003 PDF shrifti', () => {
  it('"nafas 18" o\'qiladi, mashqlar soni emas', () => {
    expect(extractVitals('pulsi 72, nafas 18, saturatsiya 98%').respiration).toBe(18);
    expect(extractVitals('nafas mashqlari 10 marta').respiration).toBeUndefined();
  });
  it('kirill matnli PDF TTF shrift bilan yig\'iladi', async () => {
    const pdf = await generateForm003Pdf({
      patient: { first_name: 'Синов', medical_record_number: '1' }, admission: {},
      daily_notes: [{ date: '2026-12-23', objective_status: 'Состояние удовлетворительное' }],
    });
    expect(pdf.toString('latin1')).toContain('/FontFile2');
  });
});

describe('extractExamText', () => {
  it("belgilar qamramagan ko'rik gaplari so'zma-so'z qoladi", () => {
    expect(extractExamText("Umumiy ahvoli qoniqarli, yurak tonlari aniq, ritmik. Qorni yumshoq. " +
      "Bachadon yaxshi qisqargan, ajralma me'yorida. Davolash rejasi: nafas olish mashqlari, kuzatuv."))
      .toBe("Yurak tonlari aniq, ritmik. Bachadon yaxshi qisqargan, ajralma me'yorida.");
  });
  it("belgiga aylanmagan mavzu matnda qoladi", () => {
    expect(extractExamText('Terisi quruq. Harorati 36.6, qon bosimi 120, 80, pulsi 72')).toBe('Terisi quruq.');
  });
  it("shikoyat va ko'rsatkichlar ko'rik matniga tushmaydi", () => {
    expect(extractExamText("Shikoyati: bosh og'rig'i, holsizlik. Nafas 18")).toBe('');
    expect(extractExamText(FULL)).toBe('');
  });
});

describe('sanitizeChecks / composeChecks', () => {
  it('shablonda yo\'q qiymat tashlanadi va matn qog\'oz tartibida', () => {
    const checks = sanitizeChecks({ abdomen: ['yumshoq', 'x'], general: 'qoniqarli', boshqa: 'y' });
    expect(checks).toEqual({ abdomen: ['yumshoq'], general: 'qoniqarli' });
    expect(composeChecks(checks, OBJECTIVE_KEYS)).toBe('Umumiy ahvoli: qoniqarli. Qorni: yumshoq.');
  });
});

describe('buildKundalikDraft', () => {
  it('ko\'rsatkich qoidadan, to\'qilgan reja tushmaydi', async () => {
    const { data, aiFailed } = await buildKundalikDraft(FULL, {
      success: true, data: { extracted: { treatment_plan: 'Antibiotikoterapiya boshlansin', temperature: 39 } },
    });
    expect(aiFailed).toBe(false);
    expect(data).toMatchObject({ temperature: 36.6, blood_pressure: '120/80', pulse: 78, treatment_plan: '' });
  });
  it('agent ishlamasa ham belgilar va ko\'rsatkichlar qoladi', async () => {
    const { data, aiFailed } = await buildKundalikDraft(FULL, { success: false });
    expect(aiFailed).toBe(true);
    expect(data.checks.general).toBe('qoniqarli');
  });
});

describe('qoralama marshrutlari', () => {
  const draft = {
    id: 'd1', admission_id: 'a1', patient_id: 'p1', section: 'kundalik', raw_text: FULL, created_at: '2026-12-23T03:00:00Z',
    admission_status: 'active',
    data_json: { temperature: 36.6, checks: { general: 'qoniqarli' }, complaints: '', objective_note: '', treatment_plan: '' },
  };
  const makeApp = ({ found = draft, claimed = 1, failInsert = false } = {}) => {
    const calls = [];
    const pool = { query: async (sql, params) => {
      calls.push({ sql, params });
      if (failInsert && /INSERT INTO daily_notes/.test(sql)) throw new Error('baza xatosi');
      if (/FROM history_drafts d JOIN/.test(sql)) return { rows: found ? [found] : [] };
      return { rows: [], rowCount: /SET status = 'confirmed'/.test(sql) ? claimed : 1 };
    } };
    const auth = (req, _res, next) => { req.user = { id: 'doc-1', name: 'Test Shifokor', role: 'doctor', tenant_id: 't1' }; next(); };
    const app = express();
    app.use(express.json());
    app.use('/api', historyRoutes(pool, auth, () => (_q, _s, n) => n()));
    return { app, calls };
  };
  const inserted = (calls) => calls.find((c) => /INSERT INTO daily_notes/.test(c.sql));
  const confirm = (app, body = {}) => request(app).post('/api/inpatient/history-drafts/d1/confirm').send(body);

  it('tasdiqlanganda kundalikka shifokor tuzatgan qiymat bilan yoziladi', async () => {
    const { app, calls } = makeApp();
    const r = await confirm(app, { temperature: 37.1, checks: { general: 'qoniqarli', skin: 'rangpar' } });
    expect(r.status).toBe(200);
    const p = inserted(calls).params;
    expect(p[5]).toBe('Test Shifokor');
    expect(p[6]).toBe('2026-12-23');
    expect(p[8]).toBe(37.1);
    expect(p[14]).toBe('Umumiy ahvoli: qoniqarli. Teri va shilliq qavatlari: rangpar.');
  });
  it('ikki marta bosilsa ikkinchi yozuv paydo bo\'lmaydi', async () => {
    const { app, calls } = makeApp({ claimed: 0 });
    expect((await confirm(app)).status).toBe(409);
    expect(inserted(calls)).toBeUndefined();
  });
  it('mantiqsiz harorat va bo\'sh qoralama rad etiladi', async () => {
    const { app, calls } = makeApp();
    expect((await confirm(app, { temperature: 366 })).status).toBe(400);
    expect((await confirm(app, { temperature: null, checks: {} })).status).toBe(400);
    expect(inserted(calls)).toBeUndefined();
  });
  it('yozishda xato bo\'lsa qoralama qaytadi', async () => {
    const { app, calls } = makeApp({ failInsert: true });
    expect((await confirm(app)).status).toBe(500);
    expect(calls.some((c) => /SET status = 'draft'/.test(c.sql))).toBe(true);
  });
  it('ovozi yo\'q bo\'limga diktant qabul qilinmaydi', async () => {
    const r = await request(makeApp().app).post('/api/inpatient/admissions/a1/history/labs/voice').send({ raw_text: 'x' });
    expect(r.status).toBe(400);
  });
});
