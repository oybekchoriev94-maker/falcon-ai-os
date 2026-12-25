import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import express from 'express';
import kioskRoutes from '../backend/routes/kiosk.js';

const TENANT = 'default';
const DOCTOR = '11111111-1111-4111-8111-111111111111';
const DATE = '2027-01-04'; // dushanba

// Shifokor 10:00–11:00 ishlaydi, 10:30 band
function fakePool({ schedule = true } = {}) {
  return {
    async query(sql) {
      let rows = [];
      if (/FROM kiosk_devices/.test(sql)) rows = [{ id: 'dev1', tenant_id: TENANT, kind: 'entry', allowed_ips: null }];
      else if (/FROM doctors/.test(sql)) rows = [{ id: DOCTOR, first_name: 'Sinov', last_name: 'Shifokor' }];
      else if (/FROM doctor_schedules/.test(sql)) {
        rows = schedule ? [{ start_time: '10:00', end_time: '11:00', slot_duration: 30 }] : [];
      } else if (/FROM appointments/.test(sql)) rows = [{ scheduled_at: new Date('2027-01-04T05:30:00Z'), t: '10:30' }];
      return { rows };
    },
  };
}

async function slots(pool) {
  const app = express();
  const pass = (req, res, next) => next();
  app.use('/api/kiosk', kioskRoutes(pool, pass, () => pass, pool));
  const server = app.listen(0);
  try {
    const url = `http://127.0.0.1:${server.address().port}/api/kiosk/slots?doctor_id=${DOCTOR}&date=${DATE}`;
    const r = await fetch(url, { headers: { 'x-kiosk-token': 'sinov' } });
    return (await r.json()).slots;
  } finally {
    server.close();
  }
}

describe('kiosk bo\'sh vaqtlari', () => {
  beforeAll(() => vi.stubEnv('TZ', 'Asia/Tashkent'));
  afterAll(() => vi.unstubAllEnvs());

  it('shifokor jadvali bo\'yicha, klinika vaqti bilan, bandlarsiz', async () => {
    expect(await slots(fakePool())).toEqual([{ time: '10:00', iso: '2027-01-04T05:00:00.000Z' }]);
  });

  it('jadvali yo\'q kunda vaqt taklif qilinmaydi', async () => {
    expect(await slots(fakePool({ schedule: false }))).toEqual([]);
  });
});
