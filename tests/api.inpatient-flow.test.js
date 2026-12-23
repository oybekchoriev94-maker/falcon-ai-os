import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { closeTestApp, getTestApp } from './helpers/test-app.js';

/**
 * Statsionar zanjiri boshdan-oyoq (test bazada, sintetik bemor):
 * shifokor ko'rigi -> "yotqizish" qarori -> kutayotganlar ro'yxati -> rozilik/shartnoma
 * -> yotqizish (koyka) -> obhod -> dori/xizmat -> operatsiya/tug'ruq protokoli -> ko'chirish -> chiqarish.
 */
let app;
let tokens = {};
let tenantId;
let unsafeQuery;
let doctorUserId;
let ward;
let beds;
const phone = `+99890${String(Date.now()).slice(-7)}`;
const patientId = randomUUID();
const apptCode = `T-IF-${Date.now()}`;
let apptId;

const as = (role) => ({ Authorization: `Bearer ${tokens[role]}` });

beforeAll(async () => {
  app = await getTestApp();
  ({ unsafeQuery } = await import('../backend/db.js'));
  const logins = {
    ceo: ['ceo', process.env.SEED_CEO_PASSWORD],
    admin: ['admin', process.env.SEED_ADMIN_PASSWORD],
    doctor: ['doctor', process.env.SEED_DOCTOR_PASSWORD],
    reception: ['receptionist', process.env.SEED_RECEPTION_PASSWORD],
  };
  for (const [k, [username, password]] of Object.entries(logins)) {
    const r = await request(app).post('/api/auth/login').send({ username, password });
    tokens[k] = r.body.token;
  }
  const dec = jwt.decode(tokens.doctor);
  tenantId = dec.tenant_id;
  doctorUserId = dec.id || dec.userId || dec.sub;

  await unsafeQuery.q(
    `INSERT INTO doctors (id, tenant_id, first_name, last_name, specialization, status)
     VALUES ($1,$2,'Test','Doctor','akusher-ginekolog','Faol') ON CONFLICT (id) DO NOTHING`,
    [doctorUserId, tenantId]
  );
  await unsafeQuery.q(
    `INSERT INTO patients (id, tenant_id, first_name, last_name, phone) VALUES ($1,$2,'Sinov','Bemorov',$3)`,
    [patientId, tenantId, phone]
  );
  const a = await unsafeQuery.q(
    `INSERT INTO appointments (tenant_id, appointment_id, patient_id, patient_name, phone, doctor_id, doctor_name, status, scheduled_at)
     VALUES ($1,$2,$3,'Sinov Bemorov',$4,$5,'Test Doctor','confirmed', NOW() + interval '3 hours') RETURNING id`,
    [tenantId, apptCode, patientId, phone, doctorUserId]
  );
  apptId = (a.rows ? a.rows[0] : a[0]).id;
});

afterAll(closeTestApp);

describe('1. Palata va koykalar', () => {
  it('palata yaratiladi va koykalar soni son sifatida qaytadi', async () => {
    const r = await request(app).post('/api/inpatient/wards').set(as('ceo'))
      .send({ name: `Sinov palata ${Date.now()}`, floor: 2, bed_count: 3 });
    expect(r.status).toBe(200);
    const list = await request(app).get('/api/inpatient/wards').set(as('ceo'));
    ward = list.body.data.find((w) => w.id === (r.body.data?.id || r.body.id)) || list.body.data.at(-1);
    expect(typeof ward.total_beds).toBe('number');
    expect(ward.total_beds).toBe(3);
    const b = await request(app).get(`/api/inpatient/wards/${ward.id}/beds`).set(as('ceo'));
    beds = b.body.data;
    expect(beds).toHaveLength(3);
  });

  it('statistika raqamlari son (satr emas), yig\'indi to\'g\'ri', async () => {
    const r = await request(app).get('/api/inpatient/stats').set(as('ceo'));
    expect(typeof r.body.data.total_beds).toBe('number');
    expect(typeof r.body.data.occupied_beds).toBe('number');
    const sum = r.body.data.wards.reduce((s, w) => s + w.total_beds, 0);
    expect(sum).toBe(r.body.data.total_beds);
  });
});

describe('2. Yotqizishdan oldingi ko\'rik (shifokor qarori)', () => {
  it('shifokor "yotqizish" qarorini yozadi -> bron pending_admission', async () => {
    const r = await request(app).post(`/api/doctor/visit/${apptId}/complete`).set(as('doctor'))
      .send({
        diagnosis: 'Homiladorlik 39 hafta, tug\'ruq belgilari',
        next_step: 'admission',
        admission_reason: 'Tug\'ruqqa yotqizish',
        admission_department: 'Tug\'ruq bo\'limi',
        raw_text: 'Homiladorlik o\'ttiz to\'qqiz hafta, qon bosimi bir yuz yigirmaga sakson',
      });
    expect(r.status).toBe(200);
    expect(r.body.appointment_status).toBe('pending_admission');
  });

  it('kutayotganlar ro\'yxatida ko\'rinadi, hujjatlar hali imzolanmagan', async () => {
    const r = await request(app).get('/api/inpatient/pending-admissions').set(as('reception'));
    expect(r.status).toBe(200);
    const row = r.body.patients.find((p) => p.patient_id === patientId);
    expect(row).toBeTruthy();
    expect(row.consent_signed).toBe(false);
    expect(row.contract_signed).toBe(false);
    expect(row.next_step_data?.admission_reason).toMatch(/Tug'ruq/);
  });
});

describe('3. Huquqiy hujjatlar nazorati', () => {
  it('rozilik/shartnomasiz yotqizib bo\'lmaydi (patient_id bilan)', async () => {
    const r = await request(app).post('/api/inpatient/admissions').set(as('reception'))
      .send({ patient_name: 'Sinov Bemorov', patient_id: patientId, ward_id: ward.id, bed_id: beds[0].id });
    expect(r.status).toBe(400);
    expect(r.body.code).toBe('LEGAL_DOCS_MISSING');
    const bed = (await request(app).get(`/api/inpatient/wards/${ward.id}/beds`).set(as('ceo'))).body.data.find((x) => x.id === beds[0].id);
    expect(bed.status).toBe('free');
  });

  it('rozilik/shartnomasiz yotqizib bo\'lmaydi (faqat ism — nazorat aylanib o\'tilmasin)', async () => {
    const r = await request(app).post('/api/inpatient/admissions').set(as('reception'))
      .send({ patient_name: 'Telefonsiz Bemor', ward_id: ward.id, bed_id: beds[2].id });
    expect(r.status).toBe(400);
    const bed = (await request(app).get(`/api/inpatient/wards/${ward.id}/beds`).set(as('ceo'))).body.data.find((x) => x.id === beds[2].id);
    expect(bed.status).toBe('free');
  });
});

describe('4. Yotqizish', () => {
  let admissionId;

  it('rozilik + shartnoma imzolanadi', async () => {
    const c = await request(app).post('/api/legal/consents').set(as('reception'))
      .send({ patient_id: patientId, kind: 'general_care', title: 'Umumiy rozilik' });
    expect(c.status).toBe(201);
    const k = await request(app).post('/api/legal/contracts').set(as('reception'))
      .send({ patient_id: patientId, patient_name: 'Sinov Bemorov', items: [{ name: 'Tug\'ruq', qty: 1, price: 1000000 }] });
    expect(k.status).toBe(201);
  });

  it('yotqiziladi: koyka band bo\'ladi, bron kutayotganlardan chiqadi', async () => {
    const r = await request(app).post('/api/inpatient/admissions').set(as('reception'))
      .send({
        patient_name: 'Sinov Bemorov', patient_id: patientId, appointment_id: apptId,
        ward_id: ward.id, bed_id: beds[0].id, diagnosis_initial: 'Homiladorlik 39 hafta',
        attending_doctor_id: doctorUserId, attending_doctor_name: 'Test Doctor',
      });
    expect(r.status).toBe(200);
    admissionId = r.body.data.id;
    const pend = await request(app).get('/api/inpatient/pending-admissions').set(as('reception'));
    expect(pend.body.patients.find((p) => p.patient_id === patientId)).toBeUndefined();
  });

  it('band koykaga ikkinchi bemor yotqizilmaydi', async () => {
    const r = await request(app).post('/api/inpatient/admissions').set(as('reception'))
      .send({ patient_name: 'Sinov Bemorov', patient_id: patientId, ward_id: ward.id, bed_id: beds[0].id });
    expect(r.status).toBe(400);
  });

  it('noto\'g\'ri koykada yotqizish xato qaytaradi va hech narsa band qilmaydi', async () => {
    const r = await request(app).post('/api/inpatient/admissions').set(as('reception'))
      .send({ patient_name: 'Sinov Bemorov', patient_id: patientId, ward_id: ward.id, bed_id: randomUUID() });
    expect(r.status).toBe(400);
  });

  it('istoriya (admission) ochiladi va ma\'lumotlari ko\'rinadi', async () => {
    const r = await request(app).get(`/api/inpatient/admissions/${admissionId}`).set(as('doctor'));
    expect(r.status).toBe(200);
    expect(r.body.data.status).toBe('active');
    expect(r.body.data.patient_id).toBe(patientId);
    expect(r.body.data.bed_number).toBeTruthy();
  });

  describe('5. Davolash jarayoni', () => {
    it('obhod: hayotiy ko\'rsatkichlar saqlanadi, xavfli qiymat ogohlantirish beradi', async () => {
      const r = await request(app).post('/api/inpatient/daily-notes').set(as('doctor'))
        .send({ admission_id: admissionId, temperature: 39.4, blood_pressure: '160/100', pulse: 118, saturation: 90,
                complaints: 'Bosh og\'rig\'i', objective_status: 'O\'rta og\'ir' });
      expect(r.status).toBe(200);
      await new Promise((res) => setTimeout(res, 500));
      const al = await unsafeQuery.q(`SELECT * FROM ai_alerts WHERE admission_id = $1`, [admissionId]);
      expect((al.rows || al).length).toBeGreaterThan(0);
    });

    it('obhodda mantiqsiz harorat (366) qabul qilinmaydi', async () => {
      const r = await request(app).post('/api/inpatient/daily-notes').set(as('doctor'))
        .send({ admission_id: admissionId, temperature: 366, pulse: 8000 });
      expect(r.status).toBe(400);
    });

    it('istoriya qoralamasi tasdiqlanmaguncha kundalikka tushmaydi', async () => {
      const count = async () => {
        const r = await unsafeQuery.q('SELECT COUNT(*) AS n FROM daily_notes WHERE admission_id = $1', [admissionId]);
        return Number((r.rows || r)[0].n);
      };
      const before = await count();
      const d = await request(app).post(`/api/inpatient/admissions/${admissionId}/history/kundalik/voice`).set(as('doctor'))
        .send({ raw_text: "Umumiy ahvoli qoniqarli. Qorni yumshoq. Harorati 36.7.", language: 'uz' });
      expect(d.status).toBe(200);
      expect(d.body.draft.data_json.checks.general).toBe('qoniqarli');
      expect(await count()).toBe(before);

      const c = await request(app).post(`/api/inpatient/history-drafts/${d.body.draft.id}/confirm`).set(as('doctor')).send({});
      expect(c.status).toBe(200);
      expect(await count()).toBe(before + 1);
      const again = await request(app).post(`/api/inpatient/history-drafts/${d.body.draft.id}/confirm`).set(as('doctor')).send({});
      expect(again.status).toBe(404);

      const h = await request(app).get(`/api/inpatient/admissions/${admissionId}/history`).set(as('doctor'));
      expect(h.status).toBe(200);
      expect(h.body.sections.find((s) => s.key === 'kundalik').count).toBe(before + 1);
    });

    it("bo'lim qoralamalari tasdiqlangach 003 jadvallariga yoziladi", async () => {
      const dictations = {
        intake: "O'zi keldi. Shikoyati: og'riq. Anamnez morbi: ikki kun. Taxminiy tashxis: homiladorlik",
        epi: "Kontakt bo'lmagan. Sayohatga bormagan. Kasalxonada yotmagan. Qon quyilmagan. Operatsiya bo'lmagan. Ukol olmagan. Manikyur qildirmagan.",
        doctor_exam: "Shikoyati: og'riq. Status genitalis: me'yorda. Klinik tashxis: homiladorlik",
        head_review: 'Davolash rejasi: kuzatuv',
      };
      const url = `/api/inpatient/admissions/${admissionId}/history`;
      for (const [section, raw_text] of Object.entries(dictations)) {
        const d = await request(app).post(`${url}/${section}/voice`).set(as('doctor')).send({ raw_text });
        expect(d.status).toBe(200);
        const c = await request(app).post(`/api/inpatient/history-drafts/${d.body.draft.id}/confirm`).set(as('doctor')).send({});
        expect(c.status).toBe(200);
      }
      const h = await request(app).get(url).set(as('doctor'));
      for (const section of Object.keys(dictations)) {
        expect(h.body.sections.find((s) => s.key === section).records.length).toBeGreaterThan(0);
      }
    });

    it('dori tayinlanadi', async () => {
      const r = await request(app).post('/api/inpatient/prescriptions').set(as('doctor'))
        .send({ admission_id: admissionId, medicine_name: 'Oksitotsin', dosage: '5 birlik', route: 'tomir ichiga', frequency: '1 marta' });
      expect(r.status).toBe(200);
    });

    it('xizmat qo\'shiladi, jami to\'g\'ri', async () => {
      const r = await request(app).post('/api/inpatient/services').set(as('doctor'))
        .send({ admission_id: admissionId, service_name: 'Qon tahlili', quantity: 2, price: 50000 });
      expect(r.status).toBe(200);
      expect(r.body.data.total).toBe(100000);
    });

    it('tug\'ruq/operatsiya protokoli chaqaloq ma\'lumoti bilan saqlanadi', async () => {
      const r = await request(app).post('/api/inpatient/operation-protocols').set(as('doctor'))
        .send({ admission_id: admissionId, surgery_name: 'Kesar kesish', newborn_gender: 'ugil', newborn_weight_gr: 3450,
                newborn_height_cm: 52, apgar_score: '8/9' });
      expect(r.status).toBe(201);
      const g = await request(app).get(`/api/inpatient/admissions/${admissionId}/operation-protocols`).set(as('doctor'));
      expect(g.body.protocols).toHaveLength(1);
      expect(g.body.protocols[0].newborn_weight_gr).toBe(3450);
    });

    it('boshqa koykaga ko\'chirish: eski bo\'shaydi, yangi band', async () => {
      const r = await request(app).post(`/api/inpatient/admissions/${admissionId}/transfer`).set(as('doctor'))
        .send({ ward_id: ward.id, bed_id: beds[1].id });
      expect(r.status).toBe(200);
      const b = (await request(app).get(`/api/inpatient/wards/${ward.id}/beds`).set(as('ceo'))).body.data;
      expect(b.find((x) => x.id === beds[0].id).status).toBe('free');
      expect(b.find((x) => x.id === beds[1].id).status).toBe('occupied');
    });

    it('band koykaga ko\'chirib bo\'lmaydi va eski koyka bo\'shatilmaydi', async () => {
      const other = await request(app).post('/api/inpatient/admissions').set(as('reception'))
        .send({ patient_name: 'Boshqa Bemor', patient_id: patientId, ward_id: ward.id, bed_id: beds[0].id });
      expect(other.status).toBe(200);
      const r = await request(app).post(`/api/inpatient/admissions/${admissionId}/transfer`).set(as('doctor'))
        .send({ ward_id: ward.id, bed_id: beds[0].id });
      expect(r.status).toBe(400);
      const b = (await request(app).get(`/api/inpatient/wards/${ward.id}/beds`).set(as('ceo'))).body.data;
      expect(b.find((x) => x.id === beds[1].id).status).toBe('occupied');
    });

    it('003-forma chop etish ishlaydi', async () => {
      const r = await request(app).get(`/api/inpatient/admissions/${admissionId}/print/003`).set(as('doctor'));
      expect(r.status).toBe(200);
    });
  });

  describe('6. Chiqarish', () => {
    it('chiqariladi: status, koyka bo\'shaydi, qayta chiqarib bo\'lmaydi', async () => {
      const r = await request(app).post('/api/inpatient/discharge').set(as('doctor'))
        .send({ admission_id: admissionId, discharge_type: 'tuzalgan', diagnosis_final: 'Tug\'ruq, sog\'lom chaqaloq' });
      expect(r.status).toBe(200);
      const g = await request(app).get(`/api/inpatient/admissions/${admissionId}`).set(as('doctor'));
      expect(g.body.data.status).toBe('discharged');
      expect(g.body.data.diagnosis_final).toMatch(/Tug'ruq/);
      const b = (await request(app).get(`/api/inpatient/wards/${ward.id}/beds`).set(as('ceo'))).body.data;
      expect(b.find((x) => x.id === beds[1].id).status).toBe('free');
      const again = await request(app).post('/api/inpatient/discharge').set(as('doctor')).send({ admission_id: admissionId });
      expect(again.status).toBe(400);
    });

    it('chiqarilgan bemorga yangi obhod/dori yozib bo\'lmaydi', async () => {
      const r = await request(app).post('/api/inpatient/daily-notes').set(as('doctor'))
        .send({ admission_id: admissionId, temperature: 36.6 });
      expect(r.status).toBe(409);
    });
  });
});
