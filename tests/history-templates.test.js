import { describe, it, expect } from 'vitest';
import inpatientRoutes from '../backend/routes/inpatient.js';
import { generateForm003Pdf } from '../backend/services/form003Generator.js';
import express from 'express';
import request from 'supertest';

function fakeInpatientPool() {
  const protocols = [];
  const diagnoses = [];
  const extracts = [];
  const admissions = [
    {
      id: 'adm-123',
      tenant_id: 'tenant-test',
      patient_id: 'pat-123',
      patient_name: 'Test Bemor',
      status: 'active',
      ward_id: 'ward-1',
      bed_id: 'bed-1',
      admission_date: '2026-11-13'
    }
  ];

  return {
    async query(sql, params) {
      const s = sql.trim();
      if (/SELECT[\s\S]*FROM admissions WHERE id = \$1/i.test(s)) {
        const found = admissions.find(a => a.id === params[0]);
        return { rows: found ? [found] : [] };
      }
      if (/INSERT INTO operation_protocols/i.test(s)) {
        const row = { id: params[0], admission_id: params[2], surgery_name: params[4], blood_loss_ml: params[12] };
        protocols.push(row);
        return { rows: [row] };
      }
      if (/SELECT[\s\S]*FROM operation_protocols WHERE admission_id = \$1/i.test(s)) {
        return { rows: protocols.filter(p => p.admission_id === params[0]) };
      }
      if (/INSERT INTO clinical_diagnoses/i.test(s)) {
        const row = { id: params[0], admission_id: params[2], clinical_diagnosis: params[9] };
        diagnoses.push(row);
        return { rows: [row] };
      }
      if (/SELECT[\s\S]*FROM clinical_diagnoses WHERE admission_id = \$1/i.test(s)) {
        return { rows: diagnoses.filter(d => d.admission_id === params[0]) };
      }
      if (/INSERT INTO medical_case_extracts/i.test(s)) {
        const row = { id: params[0], admission_id: params[2], final_diagnosis: params[11] };
        extracts.push(row);
        return { rows: [row] };
      }
      if (/SELECT[\s\S]*FROM medical_case_extracts WHERE admission_id = \$1/i.test(s)) {
        return { rows: extracts.filter(e => e.admission_id === params[0]) };
      }
      return { rows: [] };
    }
  };
}

const auth = (req, res, next) => {
  req.user = { id: 'doc-1', tenant_id: 'tenant-test', role: 'doctor', name: 'Dr. Karimov' };
  next();
};
const checkRole = (...roles) => (req, res, next) => next();

describe('DIGIMED History Templates & 003-forma Tests', () => {
  it('POST & GET operation_protocols', async () => {
    const pool = fakeInpatientPool();
    const app = express();
    app.use(express.json());
    app.use('/api', inpatientRoutes(pool, auth, checkRole));

    const createRes = await request(app).post('/api/inpatient/operation-protocols').send({
      admission_id: 'adm-123',
      surgery_name: 'Kesarevo secheniye',
      surgeon_name: 'Dr. Karimova',
      anesthesia_type: 'Spinal',
      blood_loss_ml: 250,
      newborn_gender: "o'g'il",
      newborn_weight_gr: 3500,
      newborn_height_cm: 52,
      apgar_score: '8/9'
    });
    expect(createRes.status).toBe(201);
    expect(createRes.body.success).toBe(true);

    const getRes = await request(app).get('/api/inpatient/admissions/adm-123/operation-protocols');
    expect(getRes.status).toBe(200);
    expect(getRes.body.protocols).toHaveLength(1);
    expect(getRes.body.protocols[0].surgery_name).toBe('Kesarevo secheniye');
  });

  it('POST & GET clinical_diagnoses', async () => {
    const pool = fakeInpatientPool();
    const app = express();
    app.use(express.json());
    app.use('/api', inpatientRoutes(pool, auth, checkRole));

    const createRes = await request(app).post('/api/inpatient/clinical-diagnoses').send({
      admission_id: 'adm-123',
      complaints: 'Qorinda kuchli sanchuvchi ogriq',
      clinical_diagnosis: 'Otkir appenditsit flegmonoz shakli',
      planned_operation: 'Laparoskopik appendektomiya'
    });
    expect(createRes.status).toBe(201);

    const getRes = await request(app).get('/api/inpatient/admissions/adm-123/clinical-diagnoses');
    expect(getRes.status).toBe(200);
    expect(getRes.body.diagnoses).toHaveLength(1);
    expect(getRes.body.diagnoses[0].clinical_diagnosis).toBe('Otkir appenditsit flegmonoz shakli');
  });

  it('POST & GET case_extracts (027-forma Vypiska)', async () => {
    const pool = fakeInpatientPool();
    const app = express();
    app.use(express.json());
    app.use('/api', inpatientRoutes(pool, auth, checkRole));

    const createRes = await request(app).post('/api/inpatient/case-extracts').send({
      admission_id: 'adm-123',
      admission_complaints: 'Bosh aylanishi',
      final_diagnosis: 'Gipertoniya 2-bosqich',
      recommendations: 'Amlodipin 5mg 1 mahal'
    });
    expect(createRes.status).toBe(201);

    const getRes = await request(app).get('/api/inpatient/admissions/adm-123/case-extracts');
    expect(getRes.status).toBe(200);
    expect(getRes.body.case_extracts).toHaveLength(1);
  });

  it('POST /api/inpatient/ai-history-fill extracts structured fields from dictation text', async () => {
    const pool = fakeInpatientPool();
    const app = express();
    app.use(express.json());
    app.use('/api', inpatientRoutes(pool, auth, checkRole));

    const res = await request(app).post('/api/inpatient/ai-history-fill').send({
      template_type: 'daily_note',
      raw_text: 'Bemor shikoyatlari kamaygan. Qon bosimi 120/80, tana harorati 36.6, puls 74, saturatsiya 98%. Davolash rejasi davom ettirilsin.'
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.blood_pressure).toBe('120/80');
    expect(res.body.data.temperature).toBe(36.6);
    expect(res.body.data.pulse).toBe(74);
    expect(res.body.data.saturation).toBe(98);
  });

  it('generateForm003Pdf outputs valid PDF with operations and case extracts', async () => {
    const pdfBuf = await generateForm003Pdf({
      tenant: { name: 'Oqtosh Shifoxonasi' },
      patient: { first_name: 'Barno', last_name: 'Musayeva', medical_record_number: 'MRN-789' },
      admission: { admission_date: '2026-11-10', ward_name: 'Xirurgiya 1', bed_number: '1' },
      intakes: [{ examined_at: '2026-11-10', preliminary_diagnosis: 'O\'tkir xoletsistit' }],
      clinical_diagnoses: [{ created_at: '2026-11-10', clinical_diagnosis: 'Surunkali kalkulyoz xoletsistit', planned_operation: 'Xoletsistektomiya' }],
      operation_protocols: [{ surgery_name: 'Laparoskopik xoletsistektomiya', surgeon_name: 'Dr. Karimova', blood_loss_ml: 30 }],
      case_extracts: [{ final_diagnosis: 'Tuzalgan', recommendations: 'Parhez №5' }]
    });

    expect(Buffer.isBuffer(pdfBuf)).toBe(true);
    expect(pdfBuf.slice(0, 4).toString('utf-8')).toBe('%PDF');
    expect(pdfBuf.length).toBeGreaterThan(1000);
  });
});
