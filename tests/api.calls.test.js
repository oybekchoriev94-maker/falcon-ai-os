import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createHash, randomUUID } from 'node:crypto';
import { closeTestApp, getTestApp } from './helpers/test-app.js';

/** Haqiqiy bazada: stansiya hodisa yuboradi → registratura ko'radi → javobsizni yopadi. */
let app, token, tenantId, unsafeQuery;
const pbxToken = `kd_sinov_${randomUUID()}`;
const cameraToken = `kd_sinov_${randomUUID()}`;
const run = randomUUID().slice(0, 8);
const phone = `+99890${String(Date.now()).slice(-7)}`;
const patientId = randomUUID();

const event = (call_id, name, extra = {}, tok = pbxToken) => request(app).post('/api/calls/events')
  .set('X-Device-Token', tok).send({ call_id: `${run}-${call_id}`, event: name, ...extra });
const get = (path) => request(app).get(`/api/calls${path}`).set('Authorization', `Bearer ${token}`);
const post = (path, body = {}) => request(app).post(`/api/calls${path}`).set('Authorization', `Bearer ${token}`).send(body);
const mine = (res, p = phone) => res.body.calls.filter((c) => c.phone === p);

beforeAll(async () => {
  app = await getTestApp();
  ({ unsafeQuery } = await import('../backend/db.js'));
  const res = await request(app).post('/api/auth/login').send({ username: 'admin', password: process.env.SEED_ADMIN_PASSWORD });
  token = res.body.token;
  tenantId = jwt.decode(token).tenant_id;
  for (const [tok, kind] of [[pbxToken, 'pbx'], [cameraToken, 'attendance']]) {
    await unsafeQuery.q(
      `INSERT INTO kiosk_devices (id, tenant_id, name, kind, token_hash, token_prefix) VALUES ($1,$2,'Sinov stansiya',$3,$4,'kd_sinov')`,
      [randomUUID(), tenantId, kind, createHash('sha256').update(tok).digest('hex')]);
  }
  await unsafeQuery.q(
    `INSERT INTO patients (id, tenant_id, first_name, last_name, phone) VALUES ($1,$2,'Bemor','Sinovbek',$3)`,
    [patientId, tenantId, phone]);
});

afterAll(async () => {
  if (unsafeQuery && tenantId) {
    await unsafeQuery.q(`DELETE FROM phone_calls WHERE external_id LIKE $1`, [`${run}-%`]).catch(() => {});
    await unsafeQuery.q(`DELETE FROM patients WHERE id = $1`, [patientId]).catch(() => {});
    await unsafeQuery.q(`DELETE FROM kiosk_devices WHERE name = 'Sinov stansiya'`).catch(() => {});
  }
  await closeTestApp();
});

describe('Aziza telefonda', () => {
  const doctorId = randomUUID(), serviceId = randomUUID();
  const aziza = (path, body, tok = pbxToken) => request(app).post(`/api/calls/aziza/${path}`).set('X-Device-Token', tok).send(body);
  const caller = `+99891${String(Date.now()).slice(-7)}`;
  const call_id = `${run}-ai`;
  let ai_id;
  const say = async (text) => (await aziza('turn', { ai_id, event: 'say', text })).body;

  beforeAll(async () => {
    await unsafeQuery.q(`INSERT INTO doctors (id, tenant_id, first_name, last_name, specialization, status) VALUES ($1,$2,'Sinov','Fiziyev','fizioterapevt','Faol')`, [doctorId, tenantId]);
    for (const d of [1, 2, 3, 4, 5, 6]) {
      await unsafeQuery.q(`INSERT INTO doctor_schedules (tenant_id, doctor_id, day_of_week, start_time, end_time, slot_duration) VALUES ($1,$2,$3,'08:00','17:00',20)`, [tenantId, doctorId, d]);
    }
    await unsafeQuery.q(`INSERT INTO services_catalog (id, tenant_id, name, category, specialty, price, duration_min, is_consultation, active) VALUES ($1,$2,'Fizioterapevt qabuli','Qabul','fizioterapevt',90000,20,true,true)`, [serviceId, tenantId]);
  });
  afterAll(async () => {
    await unsafeQuery.q(`UPDATE phone_calls SET appointment_id = NULL WHERE external_id = $1`, [call_id]);
    const where = `(SELECT id FROM appointments WHERE doctor_id = $1)`;
    await unsafeQuery.q(`DELETE FROM appointment_services WHERE appointment_id IN ${where}`, [doctorId]).catch(() => {});
    await unsafeQuery.q(`DELETE FROM appointments WHERE doctor_id = $1`, [doctorId]).catch(() => {});
    await unsafeQuery.q(`DELETE FROM doctor_schedules WHERE doctor_id = $1`, [doctorId]).catch(() => {});
    await unsafeQuery.q(`DELETE FROM doctors WHERE id = $1`, [doctorId]).catch(() => {});
    await unsafeQuery.q(`DELETE FROM services_catalog WHERE id = $1`, [serviceId]).catch(() => {});
    await unsafeQuery.q(`DELETE FROM patients WHERE phone = $1`, [caller]).catch(() => {});
  });

  it('faqat stansiya tokeni bilan', async () => {
    expect((await aziza('start', { call_id }, cameraToken)).status).toBe(403);
    expect((await aziza('turn', { ai_id: randomUUID(), event: 'start' })).status).toBe(404);
    expect((await aziza('next', { call_id: 'yoq' })).text).toBe('uzildi');
  });

  it('suhbat qabulga yozish bilan tugaydi va dashboardda ko\'rinadi', async () => {
    await event('ai0', 'started', { from: caller });
    await event('ai0', 'ended');
    expect(mine(await get('/?tab=missed'), caller)).toHaveLength(1);
    await event('ai', 'started', { from: caller });
    const res = await aziza('start', { call_id, from: caller });
    ai_id = res.text;
    expect(ai_id).toMatch(/^[0-9a-f-]{36}$/);
    expect((await aziza('turn', { ai_id, event: 'start' })).body).toMatchObject({ success: true, next: 'listen' });
    expect((await say('Fizioterapevtga yozilmoqchiman')).say).toMatch(/to'qson ming so'm/);
    expect((await say('ertaga')).say).toMatch(/bo'sh joy bor/);
    expect((await say('birinchisi')).say).toMatch(/Familiya/);
    expect((await say('Sinovov Bemor')).say).toMatch(/To'g'rimi/);

    const [live] = mine(await get('/live'), caller);
    expect(live).toMatchObject({ ai_name: 'Sinovov Bemor', ai_service: 'Fizioterapevt qabuli', appointment_id: null });
    expect(live.ai_transcript.at(1)).toMatchObject({ who: 'bemor', text: 'Fizioterapevtga yozilmoqchiman' });

    expect((await say("ha to'g'ri")).say).toMatch(/yozildingiz/);
    const [appt] = await unsafeQuery.q(`SELECT patient_name, phone, source, status, amount::int AS amount FROM appointments WHERE doctor_id = $1`, [doctorId]);
    expect(appt).toEqual({ patient_name: 'Sinovov Bemor', phone: caller, source: 'call', status: 'scheduled', amount: 90000 });
    expect(mine(await get('/?tab=missed'), caller)).toHaveLength(0);
    expect((await say('rahmat')).next).toBe('tamom');
    expect((await aziza('next', { call_id })).text).toBe('tamom');
    await event('ai', 'ended');
    const [row] = mine(await get('/'), caller);
    expect(row).toMatchObject({ outcome: 'aziza' });
    expect(row.appointment_id).toBeTruthy();
    expect((await aziza('turn', { ai_id, event: 'say', text: 'alo' })).status).toBe(404);
  });

  it('yozilmay uzilgan suhbat — javobsizlar ro\'yxatida', async () => {
    const from = `+99893${String(Date.now()).slice(-7)}`;
    await event('ai2', 'started', { from });
    const id = (await aziza('start', { call_id: `${run}-ai2`, from })).text;
    await aziza('turn', { ai_id: id, event: 'start' });
    await event('ai2', 'ended');
    expect(mine(await get('/?tab=missed'), from)).toHaveLength(1);
  });
});

describe('Call-markaz', () => {
  it('tokensiz yoki boshqa qurilma tokeni bilan hodisa yozib bo\'lmaydi', async () => {
    expect((await request(app).post('/api/calls/events').send({ call_id: 'x', event: 'started' })).status).toBe(401);
    expect((await event('x', 'started', {}, cameraToken)).status).toBe(403);
    expect((await event('x', 'boshqa')).status).toBe(400);
    expect((await request(app).get('/api/calls/live')).status).toBe(401);
  });

  it('jiringlayotgan qo\'ng\'iroqda bemor kartasi chiqadi', async () => {
    expect((await event('1', 'started', { from: phone.slice(1) })).status).toBe(200);
    await event('1', 'choice', { choice: 'qabul' });
    await event('1', 'queued');
    const [call] = mine(await get('/live'));
    expect(call).toMatchObject({ choice: 'qabul', outcome: null, patient: { id: patientId, name: 'Sinovbek Bemor' } });
    expect(call.visits).toEqual([]);
  });

  it('javobsiz qo\'ng\'iroq ro\'yxatga tushadi, bir raqam — bitta qator', async () => {
    await event('1', 'ended');
    await event('2', 'started', { from: phone });
    await event('2', 'ended');
    expect(mine(await get('/live'))).toHaveLength(0);
    const missed = mine(await get('/?tab=missed'));
    expect(missed).toHaveLength(1);
    expect(missed[0]).toMatchObject({ outcome: 'missed', attempts: 2 });
  });

  it('"qayta qo\'ng\'iroq qildim" shu raqamning hammasini yopadi', async () => {
    const [call] = mine(await get('/?tab=missed'));
    const res = await post(`/${call.id}/callback`, { note: 'Ertaga keladi' });
    expect(res.body).toMatchObject({ success: true, closed: 2 });
    expect(mine(await get('/?tab=missed'))).toHaveLength(0);
    expect((await post(`/${call.id}/callback`)).status).toBe(404);
  });

  it('bemor o\'zi qayta qo\'ng\'iroq qilib gaplashsa, javobsizi o\'zi yopiladi', async () => {
    await event('3', 'started', { from: phone });
    await event('3', 'ended');
    expect(mine(await get('/?tab=missed'))).toHaveLength(1);
    await event('4', 'started', { from: phone });
    await event('4', 'answered', { ext: '101' });
    expect(mine(await get('/?tab=missed'))).toHaveLength(0);
    await event('4', 'ended');
    const call = mine(await get('/')).find((c) => c.answered_ext === '101');
    expect(call.outcome).toBe('answered');
  });

  it('hodisalar teskari tartibda kelsa ham javob berilgani yo\'qolmaydi', async () => {
    const other = '+998911112233';
    await event('5', 'ended', { from: other });
    await event('5', 'answered', { from: other, ext: '102' });
    await event('5', 'started', { from: other });
    const [call] = mine(await get('/'), other);
    expect(call.outcome).toBe('answered');
    expect(mine(await get('/?tab=missed'), other)).toHaveLength(0);
  });

  it('narxni eshitib qo\'ygan bemor javobsizlar ro\'yxatiga tushmaydi', async () => {
    const other = '+998933334455';
    await event('6', 'started', { from: other });
    await event('6', 'choice', { choice: 'narx' });
    await event('6', 'ended');
    expect(mine(await get('/?tab=missed'), other)).toHaveLength(0);
    expect(mine(await get('/'), other)[0].outcome).toBe('info');
  });

  it('qabulga yozilgan qo\'ng\'iroq bron bilan bog\'lanadi', async () => {
    const [appt] = await unsafeQuery.q(
      `INSERT INTO appointments (tenant_id, appointment_id, patient_name, phone, source) VALUES ($1,$2,'Sinov',$3,'call') RETURNING id`,
      [tenantId, `SINOV-${run}`, phone]);
    const [call] = mine(await get('/'));
    expect((await post(`/${call.id}/appointment`, { appointment_id: appt.id })).status).toBe(200);
    expect(mine(await get('/')).find((c) => c.id === call.id).appointment_id).toBe(String(appt.id));
    expect((await post(`/${call.id}/appointment`, { appointment_id: 999999999 })).status).toBe(404);
    await unsafeQuery.q('DELETE FROM appointments WHERE id = $1', [appt.id]);
  });

  it('tugash xabari yo\'qolgan qo\'ng\'iroq 5 daqiqadan keyin javobsizga o\'tadi', async () => {
    const lost = `+99891${String(Date.now()).slice(-7)}`;
    await event('9', 'started', { from: lost });
    await event('9', 'queued');
    expect(mine(await get('/live'), lost)).toHaveLength(1);
    const before = (await get('/?tab=missed')).body.stats.missed;
    await unsafeQuery.q(`UPDATE phone_calls SET started_at = NOW() - INTERVAL '6 minutes' WHERE external_id = $1`, [`${run}-9`]);
    expect(mine(await get('/live'), lost)).toHaveLength(0);
    const res = await get('/?tab=missed');
    expect(mine(res, lost)[0]).toMatchObject({ outcome: 'missed' });
    expect(res.body.stats.missed).toBe(before + 1);
  });

  it('yashirin raqam qayta qo\'ng\'iroq ro\'yxatiga tushmaydi, tarixda ko\'rinadi', async () => {
    await event('10', 'started', { from: 'anonymous' });
    await event('10', 'queued');
    await event('10', 'ended');
    expect(mine(await get('/?tab=missed'), null)).toHaveLength(0);
    expect(mine(await get('/?tab=all'), null).length).toBeGreaterThan(0);
  });
});
