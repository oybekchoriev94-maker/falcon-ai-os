import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { closeTestApp, getTestApp } from './helpers/test-app.js';
import { saveUnanswered } from '../backend/services/aziza-questions.js';
import { tickPregnancyReminders } from '../backend/cron/pregnancy-reminders.js';

/** Haqiqiy bazada: bemor savoli → shifokor javobi; hafta eslatmasi. */
let app, adminToken, doctorToken, tenantId, code, unsafeQuery, withTenant;
// Faqat harf: uzun raqam telefon deb yashiriladi
const word = `sinovmeva${String(Date.now()).replace(/\d/g, (d) => 'abcdefghij'[d])}`;
const tgId = `9${Date.now()}`;
const doctorUserId = randomUUID();
const as = (token, method, path) => request(app)[method](`/api/v1/aziza${path}`).set('Authorization', `Bearer ${token}`);

beforeAll(async () => {
  app = await getTestApp();
  ({ unsafeQuery, withTenantTransaction: withTenant } = await import('../backend/db.js'));
  const res = await request(app).post('/api/auth/login').send({ username: 'admin', password: process.env.SEED_ADMIN_PASSWORD });
  adminToken = res.body.token;
  const claims = jwt.decode(adminToken);
  tenantId = claims.tenant_id;
  [{ code }] = await unsafeQuery.q('SELECT code FROM tenants WHERE id = $1', [tenantId]);
  doctorToken = jwt.sign({ ...claims, id: doctorUserId, username: 'sinov-shifokor', role: 'doctor' }, process.env.JWT_SECRET);
});

afterAll(async () => {
  if (unsafeQuery) {
    await unsafeQuery.q('DELETE FROM aziza_questions WHERE question LIKE $1', [`%${word}%`]).catch(() => {});
    await unsafeQuery.q('DELETE FROM aziza_knowledge_base WHERE title LIKE $1', [`%${word}%`]).catch(() => {});
    await unsafeQuery.q('DELETE FROM aziza_reminder_log WHERE telegram_id = $1', [tgId]).catch(() => {});
    await unsafeQuery.q('DELETE FROM telegram_users WHERE telegram_id = $1', [tgId]).catch(() => {});
  }
  await closeTestApp();
});

describe('Aziza: javobsiz savollar', () => {
  let question;
  const content = 'Sinov javobi: shifokoringiz bilan kelishib iste\'mol qiling.';

  it('login talab qiladi', async () => {
    expect((await request(app).get('/api/v1/aziza/questions')).status).toBe(401);
  });

  it('takror savol bitta qatorda sanaladi va raqam saqlanmaydi', async () => {
    const save = (text) => withTenant(tenantId, (db) => saveUnanswered(db, tenantId, text));
    await save(`${word} yesa bo'ladimi 90 123 45 67`);
    await save(`${word} yesa bo'ladimi 90 123 45 67`);
    const res = await as(adminToken, 'get', '/questions');
    expect(res.status).toBe(200);
    const mine = res.body.items.filter((q) => q.question.includes(word));
    expect(mine).toHaveLength(1);
    expect(mine[0].times).toBe(2);
    expect(mine[0].question).not.toMatch(/\d/);
    [question] = mine;
  });

  it('admin javob yoza olmaydi, shifokor yozadi va savol yopiladi', async () => {
    const body = { question_id: question.id, title: `${word} haqida`, content, keywords: [word] };
    expect((await as(adminToken, 'post', '/answers').send(body)).status).toBe(403);
    const saved = await as(doctorToken, 'post', '/answers').send(body);
    expect(saved.status).toBe(201);
    const open = await as(doctorToken, 'get', '/questions');
    expect(open.body.items.some((q) => q.id === question.id)).toBe(false);
    const answer = (await as(doctorToken, 'get', '/answers')).body.items.find((a) => a.id === saved.body.item.id);
    expect(answer.keywords).toContain(question.question);
    expect(answer.approved_at).toBeTruthy();

    const off = await as(doctorToken, 'put', `/answers/${answer.id}`).send({ ...body, is_active: false });
    expect(off.status).toBe(200);
  });

  it('favqulodda yozuv o\'zgarmaydi', async () => {
    const [red] = await unsafeQuery.q(
      `INSERT INTO aziza_knowledge_base (clinic_id, category, title, keywords, content, triage_hint, is_active)
       VALUES ($1, 'faq', $2, '{}', 'x', 'red', false) RETURNING id`, [code, `${word} qizil`]);
    const res = await as(doctorToken, 'put', `/answers/${red.id}`).send({ title: `${word} qizil`, content });
    expect(res.status).toBe(404);
  });

  it('savolni olib tashlash mumkin', async () => {
    await withTenant(tenantId, (db) => saveUnanswered(db, tenantId, `${word} boshqa savol`));
    const q = (await as(adminToken, 'get', '/questions')).body.items.find((x) => x.question.includes(`${word} boshqa`));
    expect((await as(adminToken, 'post', `/questions/${q.id}/dismiss`).send({})).status).toBe(200);
    expect((await as(adminToken, 'post', `/questions/${randomUUID()}/dismiss`).send({})).status).toBe(404);
  });
});

describe('Aziza: hafta eslatmasi', () => {
  // 10:00 Toshkent; LMP shunday tanlanganki, bugun 10 hafta 3 kun (1-skriningga 4 kun)
  const now = new Date(`${new Date().toISOString().slice(0, 10)}T05:00:00Z`);
  const lmp = new Date(now - 73 * 86400000).toISOString().slice(0, 10);
  const sent = [];
  const fetchImpl = async (_url, init) => { sent.push(JSON.parse(init.body)); return { json: async () => ({ ok: true }) }; };
  const run = () => tickPregnancyReminders({ now, fetchImpl });
  let oldToken;

  beforeAll(async () => {
    oldToken = process.env.TELEGRAM_TOKEN_PATIENT;
    process.env.TELEGRAM_TOKEN_PATIENT = 'sinov';
    await unsafeQuery.q('INSERT INTO telegram_users (tenant_id, telegram_id, lmp_date) VALUES ($1, $2, $3)', [tenantId, tgId, lmp]);
    await unsafeQuery.q(
      `INSERT INTO aziza_knowledge_base (clinic_id, category, title, keywords, content, triage_hint, is_active)
       SELECT $1, 'faq', '1-skrining (11 hafta) ' || $2, '{}', 'Sinov matni', 'green', true`, [code, word]);
  });
  afterAll(() => {
    if (oldToken === undefined) delete process.env.TELEGRAM_TOKEN_PATIENT;
    else process.env.TELEGRAM_TOKEN_PATIENT = oldToken;
  });

  it('ruxsat bermagan ayolga yuborilmaydi', async () => {
    await run();
    expect(sent.filter((m) => m.chat_id === tgId)).toHaveLength(0);
  });

  it('ruxsat berilsa bir marta yuboriladi', async () => {
    await unsafeQuery.q('UPDATE telegram_users SET aziza_reminders = true WHERE telegram_id = $1', [tgId]);
    await run();
    await run();
    const mine = sent.filter((m) => m.chat_id === tgId);
    expect(mine).toHaveLength(1);
    expect(mine[0].text).toContain('skrining');
  });
});
