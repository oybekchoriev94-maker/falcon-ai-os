// ============================================================
// Ovozli istoriya (003-forma) — jonli sinovda (2026-12) topilgan kamchiliklar qaytmasin.
// Barcha ism va diktantlar o'ylab topilgan.
// ============================================================
import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

const llmJson = vi.fn();
vi.mock('../ai/core/tools.js', async (orig) => ({ ...(await orig()), llmJson: (...a) => llmJson(...a) }));
const llm = vi.fn();
vi.mock('../ai/engines/llm.js', async (orig) => ({ ...(await orig()), llm: (...a) => llm(...a) }));

const { restoreUzbekApostrophes: fix } = await import('../ai/core/uz-medical-orthography.js');
const { prepareScribeResult, nameFromDictation } = await import('../backend/services/scribe-guard.js');
const { handler: admission } = await import('../ai/agents/admission-scribe.js');
const { MEDICAL_SKILLS } = await import('../ai/protocols/medical-skills.js');
const { default: inpatientRoutes, shiftNow } = await import('../backend/routes/inpatient.js');

beforeEach(() => { llmJson.mockReset(); llm.mockReset(); });

describe('restoreUzbekApostrophes', () => {
  it.each([
    ['Muddatidan oldin tugruq', "Muddatidan oldin tug'ruq"],
    ['tugriq xavfi', "tug'ruq xavfi"],
    ['Ogriqlar kuchaygan, Boyi 165', "Og'riqlar kuchaygan, Bo'yi 165"],
    ['ozi keldi, yotal yoq', "o'zi keldi, yo'tal yo'q"],
    ['bogimda ogriq', "bo'g'imda og'riq"],
  ])('%s', (a, b) => expect(fix(a)).toBe(b));

  it("boshqa ma'nosi bor, ism va kirill so'zlarga tegmaydi", () => {
    for (const s of ["ot, ong, on, boyi ketdi", 'Togayev Botir', 'Боль в животе', "og'riq bo'yi 165"]) {
      expect(fix(s)).toBe(s);
    }
  });
  it('ikki marta qo\'llansa ham bir xil', () => expect(fix(fix('togri ogriq'))).toBe("to'g'ri og'riq"));
});

describe('umumiy ko\'rik shabloni', () => {
  const text = "Bemor Sinov Testov, 45 yosh. Bosh og'rig'iga shikoyat qiladi. Qon bosimi 130/90, puls 90. " +
    "Tashxis arterial gipertenziya. Enalapril 10 mg kuniga 2 marta. Tuz iste'molini kamaytirish.";

  it('shikoyat, bosim, puls, tavsiya va ism yo\'qolmaydi; maslahat dori bo\'lib qolmaydi', () => {
    const empty = Object.fromEntries(Object.keys(MEDICAL_SKILLS.umumiy.schema).map((k) => [k, '']));
    const r = prepareScribeResult({
      ...empty, complaints: "bosh og'rig'i", diagnosis: 'arterial gipertenziya',
      medicines: "Enalapril 10 mg kuniga 2 marta, tuz iste'molini kamaytirish",
    }, text);
    expect(r.ok).toBe(true);
    expect(r.data).toMatchObject({
      patient_name: 'Sinov Testov', bp: '130/90', pulse: '90', diagnosis: 'arterial gipertenziya',
      medicines: 'Enalapril 10 mg kuniga 2 marta', recommendations: "tuz iste'molini kamaytirish",
    });
  });

  it('maslahatga o\'xshash dori (dozasi bor) o\'chirilmaydi', () => {
    const r = prepareScribeResult({ medicines: 'Enalapril 10 mg', medications: [{ name: 'Enalapril', dose: '10 mg' }, { name: "Tuz iste'molini kamaytirish" }] }, text);
    expect(r.data.medicines).toBe('Enalapril 10 mg');
    expect(r.data.medications).toHaveLength(1);
    expect(r.data.recommendations).toBe("Tuz iste'molini kamaytirish");
  });

  it('shablonda yo\'q kalit (masalan UZI) bosim bilan to\'ldirilmaydi', () => {
    expect(prepareScribeResult({ conclusion: 'arterial gipertenziya' }, text).data).toEqual({ conclusion: 'arterial gipertenziya' });
  });
});

describe('nameFromDictation', () => {
  it.each([
    ['Bemor Sinov Testovning ahvoli yaxshi', 'Sinov Testov'],
    ['Bemor Namunayeva Sinova, 30 yosh', 'Namunayeva Sinova'],
    ['Bemor shifokor Testov Sinov qabulida', ''],
    ['Bemor Testov shikoyat qiladi', ''],
    ['Bemor yaxshi his qilyapti', ''],
  ])('%s -> "%s"', (t, e) => expect(nameFromDictation(t)).toBe(e));
});

describe('jonli ovoz sinovi (STT kichik harf va vergul bilan yozadi)', () => {
  const t = "Bemor sinov testov, shikoyati, bosh og'rig'i va holsizlik 3 kundan beri, qon bosimi 130, 90, puls 90, tashxis arterial gipertenziya.";

  it('ism, shikoyat va bosim to\'g\'ri chiqadi', () => {
    const r = prepareScribeResult({ patient_name: '', complaints: 'Sinov testov', bp: '130, 90', pulse: '90', diagnosis: 'Arterial gipertenziya' }, t);
    expect(r.data).toMatchObject({
      patient_name: 'Sinov Testov', complaints: "bosh og'rig'i va holsizlik 3 kundan beri", bp: '130/90', pulse: '90',
    });
  });
  it('shikoyat boshidagi ism olib tashlanadi', () => {
    expect(prepareScribeResult({ complaints: "Sinov testov, bosh og'rig'i, holsizlik" }, t).data.complaints)
      .toBe("bosh og'rig'i, holsizlik");
  });
  it('to\'g\'ri shikoyatga tegilmaydi', () => {
    expect(prepareScribeResult({ complaints: "bosh og'rig'i" }, t).data.complaints).toBe("bosh og'rig'i");
  });
  it("og'rigi -> og'rig'i", () => expect(fix("og'rigi va ogriq")).toBe("og'rig'i va og'riq"));
  it('model haroratni tashlasa ham aytilgani olinadi', async () => {
    llmJson.mockResolvedValueOnce({ complaints: "og'riq" });
    expect((await admission({ text: "Tana harorati 36.8. Og'riq." })).fields.temperature_on_admission).toBe(36.8);
  });
});

describe('admission-scribe: 003-forma muqovasi', () => {
  const text = "Bemor Sinova Testova. 2 soatdan beri qorin pastida tutqanoqli og'riq. Tashxis muddatidagi homiladorlik.";

  it('izohga tushgan shikoyat "complaints" ga ko\'chadi, boshlanish vaqti olinadi', async () => {
    llmJson.mockResolvedValueOnce({ complaints: '', diagnosis_initial: 'muddatidagi homiladorlik', notes: "2 soatdan beri qorin pastida tutqanoqli og'riq." });
    const { fields } = await admission({ text });
    expect(fields.complaints).toBe("2 soatdan beri qorin pastida tutqanoqli og'riq.");
    expect(fields.notes).toBe('');
    expect(fields.time_since_onset).toBe('2 soat');
    expect(fields.diagnosis_initial).toBe('muddatidagi homiladorlik');
  });

  it('model shikoyatni butunlay tashlasa — diktantdan olinadi', async () => {
    llmJson.mockResolvedValueOnce({ diagnosis_initial: 'muddatidagi homiladorlik' });
    expect((await admission({ text })).fields.complaints).toContain("tutqanoqli og'riq");
  });

  it('to\'qilgan tashxis va o\'lcham bo\'shatiladi', async () => {
    llmJson.mockResolvedValueOnce({ diagnosis_initial: 'Pnevmoniya', height_cm: 170, weight_kg: 65 });
    const r = await admission({ text });
    expect(r.fields).toMatchObject({ diagnosis_initial: '', height_cm: null, weight_kg: null });
    expect(r.cleared).toEqual(expect.arrayContaining(['diagnosis_initial', 'height_cm', 'weight_kg']));
  });
});

describe('smena klinika vaqti bilan', () => {
  it.each([['03:00', 'ertalab'], ['08:00', 'kunduz'], ['14:00', 'kechqurun'], ['20:00', 'tun']])('UTC %s -> %s', (t, e) => {
    const tz = process.env.TZ;
    process.env.TZ = 'Asia/Tashkent';
    try { expect(shiftNow(new Date(`2026-12-20T${t}:00Z`))).toBe(e); }
    finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; }
  });
});

describe('statsionar marshrutlari', () => {
  const makeApp = (note) => {
    const calls = [];
    const pool = { query: async (sql, params) => {
      calls.push({ sql, params });
      return { rows: /FROM daily_notes n JOIN/.test(sql) && note ? [note] : [], rowCount: 1 };
    } };
    const auth = (req, _res, next) => { req.user = { id: 'doc-1', role: 'doctor', tenant_id: 't1' }; req.tenant_id = 't1'; next(); };
    const app = express();
    app.use(express.json());
    app.use('/api', inpatientRoutes(pool, auth, () => (_q, _s, n) => n()));
    return { app, calls };
  };
  const note = { id: 'n1', doctor_id: 'doc-1', patient_id: 'p1', admission_id: 'a1', status: 'active', is_today: true };

  it('obhod tuzatilganda yangi yozuv qo\'shilmaydi, faqat yuborilgan maydon yangilanadi', async () => {
    const { app, calls } = makeApp(note);
    const r = await request(app).put('/api/inpatient/daily-notes/n1').send({ temperature: 36.8, complaints: null, raw_text: 'x' });
    expect(r.status).toBe(200);
    const upd = calls.find((c) => /^UPDATE daily_notes/.test(c.sql));
    expect(upd.sql).toBe('UPDATE daily_notes SET temperature = $1, complaints = $2 WHERE id = $3 AND tenant_id = $4');
    expect(upd.params).toEqual([36.8, null, 'n1', 't1']);
    expect(calls.some((c) => /INSERT INTO daily_notes/.test(c.sql))).toBe(false);
  });

  it.each([
    ['boshqa shifokor', { ...note, doctor_id: 'doc-2' }, 403],
    ['kechagi yozuv', { ...note, is_today: false }, 409],
    ['chiqarilgan bemor', { ...note, status: 'discharged' }, 409],
    ['topilmadi', null, 404],
  ])('tuzatish rad etiladi: %s', async (_n, row, code) => {
    const { app, calls } = makeApp(row);
    const r = await request(app).put('/api/inpatient/daily-notes/n1').send({ pulse: 80 });
    expect(r.status).toBe(code);
    expect(calls.some((c) => /^UPDATE/.test(c.sql))).toBe(false);
  });

  it('ai-history-fill: to\'qilgan qiymat va 0 tushmaydi', async () => {
    llm.mockResolvedValueOnce({ surgery_name: 'Appendektomiya', operation_description: 'kesma tikildi', blood_loss_ml: 0, newborn_weight_gr: 3400 });
    const r = await request(makeApp().app).post('/api/inpatient/ai-history-fill')
      .send({ template_type: 'operation_protocol', raw_text: 'Appendektomiya bajarildi, kesma tikildi.' });
    expect(r.body.structured).toBe(true);
    expect(r.body.data.surgery_name).toBe('Appendektomiya');
    expect(r.body.data.blood_loss_ml).toBeUndefined();
    expect(r.body.data.newborn_weight_gr).toBeUndefined();
    expect(r.body.grounding_warnings.length).toBe(1);
  });

  it('ai-history-fill: model ishlamasa structured=false', async () => {
    llm.mockRejectedValueOnce(new Error('ulanmadi'));
    const r = await request(makeApp().app).post('/api/inpatient/ai-history-fill').send({ template_type: 'stat_doctor', raw_text: 'Puls 74' });
    expect(r.body).toMatchObject({ success: true, structured: false });
  });
});
