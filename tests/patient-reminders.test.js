import { describe, it, expect, vi } from 'vitest';
import { pickApproaching } from '../backend/cron/queue-notify.js';
import { isQuietHour, tickAppointmentReminders, tickFollowUps } from '../backend/cron/patient-reminders.js';
import { appointmentReminder, labResultReady, plain } from '../ai/agents/patient-notify.js';

const p = (id, over = {}) => ({ tenant_id: 't', doctor_id: 'd', appointment_id: id, status: 'scheduled', telegram_id: `tg${id}`, notified: false, ...over });

describe('Navbat yaqinlashdi xabari', () => {
  it('faqat ikkinchi kutayotganga boradi', () => {
    expect(pickApproaching([p(1), p(2), p(3)]).map((r) => r.appointment_id)).toEqual([2]);
  });
  it('xabar olgan bemor sanoqda qoladi: keyingilarga ketib qolmaydi', () => {
    expect(pickApproaching([p(1), p(2, { notified: true }), p(3), p(4)])).toEqual([]);
  });
  it('Telegrami yo\'q bemor ham navbatda sanaladi', () => {
    expect(pickApproaching([p(1, { telegram_id: null }), p(2), p(3)]).map((r) => r.appointment_id)).toEqual([2]);
  });
  it('qabuldagi bemor kutayotgan hisoblanmaydi, shifokorlar alohida', () => {
    const rows = [p(1, { status: 'in_progress' }), p(2), p(3), p(4, { doctor_id: 'x' }), p(5, { doctor_id: 'x' })];
    expect(pickApproaching(rows).map((r) => r.appointment_id)).toEqual([3, 5]);
  });
});

describe('Tungi soat', () => {
  it('9:00–19:00 dan tashqarida bazaga ham, bemorga ham murojaat yo\'q', async () => {
    const pool = { query: vi.fn() };
    const now = new Date('2026-12-29T23:00:00Z'); // Toshkentda 04:00
    await tickAppointmentReminders({ now, pool });
    await tickFollowUps({ now, pool });
    expect(pool.query).not.toHaveBeenCalled();
    expect([3.99, 4, 13.99, 14].map((h) => isQuietHour(new Date(Date.UTC(2026, 11, 29) + h * 3600000)))).toEqual([true, false, false, true]);
  });
});

describe('Xabar matni', () => {
  const base = { clinic_name: 'Oqtosh', doctor_name: 'Sinov_ov *A*', scheduled_at: '2030-01-02T20:00:00.000Z', hours_before: 24, clinic_phone: '+998 88 849 03 30' };
  it('Toshkent vaqti va hafta kuni, klinika raqami, Markdown belgilarisiz ism', () => {
    const { message } = appointmentReminder.handler(base);
    expect(message).toContain('3-yanvar (payshanba) soat 01:00');
    expect(message).toContain('+998 88 849 03 30');
    expect(message).toContain('Shifokor: Sinov ov A\n');
  });
  it('"Bugun" Toshkent sanasi bo\'yicha', () => {
    vi.useFakeTimers({ now: new Date('2030-01-02T18:00:00Z') }); // Toshkentda 23:00, 2-yanvar
    try {
      expect(appointmentReminder.handler(base).message).not.toContain('Bugun');
      expect(appointmentReminder.handler({ ...base, scheduled_at: '2030-01-02T04:00:00.000Z' }).message).toContain('Bugun soat 09:00');
    } finally { vi.useRealTimers(); }
  });
  it('havoladagi pastki chiziq buzilmaydi', () => {
    const { message } = labResultReady.handler({ clinic_name: 'O', test_name: 'T', patient_name: 'A', result_url: 'https://x.uz/a_b' });
    expect(message).toContain('https://x.uz/a\\_b');
    expect(plain(null)).toBe('');
  });
});
