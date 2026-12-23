import { describe, it, expect } from 'vitest';
import { callAppointment } from '../backend/services/appointment-call.js';

const fakePool = (row) => {
  const calls = [];
  return { calls, query: async (sql, params) => { calls.push({ sql, params }); return { rows: calls.length === 1 && row ? [row] : [] }; } };
};

describe('callAppointment — registraturadan chaqirish', () => {
  it('kelgan bemorni qabulga chaqiradi', async () => {
    const pool = fakePool({ id: 5, patient_name: 'Sinov Bemor' });
    await callAppointment(pool, { tenantId: 't', appointmentId: 5 });
    expect(pool.calls[0].params).toEqual(['t', 5, 'in_progress']);
    expect(pool.calls[0].sql).toMatch(/arrived_at IS NOT NULL/);
    expect(pool.calls).toHaveLength(1);
  });

  it('yakunlanganda navbat yozuvi ham yopiladi', async () => {
    const pool = fakePool({ id: 5, patient_name: 'Sinov Bemor' });
    await callAppointment(pool, { tenantId: 't', appointmentId: 5, done: true });
    expect(pool.calls[0].params).toEqual(['t', 5, 'completed']);
    expect(pool.calls[1].sql).toMatch(/UPDATE patient_queue SET status = 'completed'/);
    expect(pool.calls[1].params).toEqual(['t', 'Sinov Bemor']);
  });

  it('kelmagan yoki topilmagan bemor — 404', async () => {
    await expect(callAppointment(fakePool(null), { tenantId: 't', appointmentId: 9 })).rejects.toMatchObject({ status: 404 });
  });
});
