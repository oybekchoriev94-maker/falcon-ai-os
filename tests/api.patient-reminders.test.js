import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { closeTestApp, getTestApp } from './helpers/test-app.js';
import { tickAppointmentReminders, tickFollowUps, tickNoShow } from '../backend/cron/patient-reminders.js';
import { tickQueueNotify } from '../backend/cron/queue-notify.js';

/**
 * Cron'lar tenant konteksti YO'Q holda, RLS yoqilgan haqiqiy bazada ishlaydi.
 * Ilgari ular bo'sh natija olib, jim turardi.
 */
let unsafeQuery, getPool, oldToken;
const T = 'default';
const run = String(Date.now());
const doctorId = randomUUID();
const now = new Date(`${new Date().toISOString().slice(0, 10)}T05:00:00Z`); // Toshkentda 10:00
const at = (days, hour) => new Date(now.getTime() + days * 86400000 + (hour - 10) * 3600000);
const sent = [];
const mine = (chat) => sent.filter((m) => m.chat_id === `${run}${chat}`);
const patients = {};
let n = 0;

async function addPatient(key, telegram = true) {
  patients[key] = randomUUID();
  await unsafeQuery.q(
    'INSERT INTO patients (id, tenant_id, first_name, last_name, phone, telegram_id) VALUES ($1, $2, $3, $4, $5, $6)',
    [patients[key], T, 'Sinov', key, `+99890${run.slice(-6)}${'abcdx'.indexOf(key)}`, telegram ? `${run}${key}` : null]);
}
async function addAppointment(key, scheduledAt, over = {}) {
  const v = { status: 'scheduled', arrived: null, pay: 'pending', created: new Date(now - 86400000), ...over };
  n += 1;
  const [row] = await unsafeQuery.q(
    `INSERT INTO appointments (tenant_id, appointment_id, patient_id, patient_name, doctor_id, doctor_name, status, scheduled_at, arrived_at, payment_status, created_at)
     VALUES ($1, $2, $3, $4, $5, 'Sinov Shifokor', $6, $7, $8, $9, $10) RETURNING id`,
    [T, `ESL-${run}-${n}`, patients[key], key, doctorId, v.status, scheduledAt, v.arrived, v.pay, v.created]);
  return row.id;
}
const status = async (id) => (await unsafeQuery.q('SELECT status FROM appointments WHERE id = $1', [id]))[0].status;

beforeAll(async () => {
  await getTestApp();
  ({ unsafeQuery, getPool } = await import('../backend/db.js'));
  oldToken = process.env.TELEGRAM_TOKEN_PATIENT;
  process.env.TELEGRAM_TOKEN_PATIENT = 'sinov';
  vi.stubGlobal('fetch', async (_url, init) => { sent.push(JSON.parse(init.body)); return { json: async () => ({ ok: true, result: {} }) }; });
  await unsafeQuery.q(
    "INSERT INTO doctors (id, tenant_id, first_name, last_name, specialization, status) VALUES ($1, $2, 'Sinov', 'Eslatma', 'terapevt', 'Faol')", [doctorId, T]);
  for (const k of ['a', 'b', 'c', 'd']) await addPatient(k);
  await addPatient('x', false);
});

afterAll(async () => {
  vi.unstubAllGlobals();
  if (oldToken === undefined) delete process.env.TELEGRAM_TOKEN_PATIENT;
  else process.env.TELEGRAM_TOKEN_PATIENT = oldToken;
  if (unsafeQuery) {
    const ids = Object.values(patients);
    await unsafeQuery.q('DELETE FROM patient_notifications WHERE patient_id = ANY($1::uuid[])', [ids]).catch(() => {});
    await unsafeQuery.q('DELETE FROM appointments WHERE doctor_id = $1', [doctorId]).catch(() => {});
    await unsafeQuery.q('DELETE FROM patients WHERE id = ANY($1::uuid[])', [ids]).catch(() => {});
    await unsafeQuery.q('DELETE FROM doctors WHERE id = $1', [doctorId]).catch(() => {});
  }
  await closeTestApp();
});

describe('Bemor eslatmalari (tenant kontekstisiz, RLS bilan)', () => {
  it('oddiy pool bu yerda hech narsa ko\'rmaydi — platforma pooli shart', async () => {
    await addAppointment('d', at(5, 12));
    expect((await getPool().query('SELECT 1 FROM appointments WHERE doctor_id = $1', [doctorId])).rows).toHaveLength(0);
  });

  it('ertangi bronga bir marta eslatadi, hozirgina yozilgan va bekor qilinganiga yo\'q', async () => {
    await addAppointment('a', at(1, 8), { status: 'confirmed' });
    await addAppointment('b', at(1, 11), { created: now });
    await addAppointment('c', at(1, 12), { status: 'cancelled' });
    await tickAppointmentReminders({ now });
    await tickAppointmentReminders({ now });
    expect(mine('a')).toHaveLength(1);
    expect(mine('a')[0].text).toContain('soat 08:00');
    expect([mine('b'), mine('c'), mine('d')].flat()).toHaveLength(0);
    const [log] = await unsafeQuery.q('SELECT status, tenant_id FROM patient_notifications WHERE patient_id = $1', [patients.a]);
    expect(log).toEqual({ status: 'sent', tenant_id: T });
  });

  it('navbatda faqat ikkinchi bemorga, qayta ishlaganda ham hammaga ketmaydi', async () => {
    sent.length = 0;
    await addAppointment('x', at(0, 9), { arrived: at(0, 8) });
    await addAppointment('b', at(0, 9.5), { arrived: at(0, 8.2) });
    await addAppointment('c', at(0, 9.75), { arrived: at(0, 8.4) });
    await tickQueueNotify({ now });
    await tickQueueNotify({ now });
    expect(mine('b')).toHaveLength(1);
    expect([mine('c'), mine('d')].flat()).toHaveLength(0);
  });

  it('kelmadi: kun davomida emas, faqat kuni o\'tgach va to\'lanmagan bo\'lsa', async () => {
    const late = await addAppointment('d', at(0, 8.5));
    const missed = await addAppointment('d', at(-1, 12));
    const paid = await addAppointment('d', at(-1, 13), { pay: 'paid', status: 'confirmed' });
    await tickNoShow({ now });
    expect([await status(late), await status(missed), await status(paid)]).toEqual(['scheduled', 'no_show', 'confirmed']);
  });

  it('chiqarilganidan keyingi so\'rov haqiqiy bazada xatosiz ishlaydi', async () => {
    await expect(tickFollowUps({ now })).resolves.toBeUndefined();
  });
});
