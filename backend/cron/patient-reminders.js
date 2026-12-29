// ============================================================
// FALCON AI OS — Bemor xabarnomalari cron loop (Bosqich O)
//
// setInterval bilan har 15 daqiqada:
//   1) Ertangi bronlarga reminder yuboradi
//      (agar hali yuborilmagan bo'lsa — unique index dedupe qiladi)
//   2) 7 kun oldin chiqarilgan admissionlarga follow-up
//   3) Kuni o'tgan, bemor kelmagan bronni "no_show" qiladi
//
// Cron so'rovdan tashqarida ishlaydi, tenant konteksti yo'q: RLS ostida
// oddiy pool HECH NARSA ko'rmaydi (xato ham bermaydi). Shuning uchun
// platforma pooli ishlatiladi.
//
// Xatolar loop'ni to'xtatmaydi (klinika ish jarayoni buzilmasin).
// ============================================================

import { getPlatformPool } from '../db.js';
import { sendPatientNotification, fetchClinicInfo } from '../services/notifications.js';
import { serviceLabel } from '../services/service-label.js';
import { appointmentReminder, followUpScheduler } from '../../ai/agents/patient-notify.js';

const TICK_MS = 15 * 60 * 1000;  // 15 daqiqa
let started = false;

// Bemorga tunda xabar bormasin
export function isQuietHour(now) {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tashkent', hour: '2-digit', hourCycle: 'h23' }).format(now));
  return hour < 9 || hour >= 19;
}

export async function tickAppointmentReminders({ now = new Date(), pool = getPlatformPool() } = {}) {
  if (isQuietHour(now)) return;
  // Ertangi (Toshkent sanasi) bronlar. Hozirgina yozilganga darhol eslatilmaydi.
  const { rows } = await pool.query(`
    SELECT a.id, a.tenant_id, a.patient_id, a.scheduled_at,
           a.doctor_name, a.appointment_id AS code,
           s.name AS service_name,
           d.specialization AS doctor_spec,
           p.telegram_id, p.first_name || ' ' || COALESCE(p.last_name, '') AS patient_name
    FROM appointments a
    LEFT JOIN services_catalog s ON s.id = a.service_id AND s.tenant_id = a.tenant_id
    LEFT JOIN doctors d ON d.id = a.doctor_id AND d.tenant_id = a.tenant_id
    LEFT JOIN patients p ON p.id = a.patient_id AND p.tenant_id = a.tenant_id
    JOIN tenants t ON t.id = a.tenant_id AND t.status = 'active'
    WHERE a.status IN ('scheduled', 'confirmed')
      AND a.patient_id IS NOT NULL
      AND p.telegram_id IS NOT NULL
      AND (a.scheduled_at AT TIME ZONE 'Asia/Tashkent')::date = ($1::timestamptz AT TIME ZONE 'Asia/Tashkent')::date + 1
      AND a.created_at < $1::timestamptz - INTERVAL '3 hours'
      AND NOT EXISTS (
        SELECT 1 FROM patient_notifications n
        WHERE n.appointment_id = a.id AND n.kind = 'reminder_24h'
      )
    ORDER BY a.scheduled_at
    LIMIT 100
  `, [now]);

  for (const r of rows) {
    try {
      const clinic = await fetchClinicInfo(pool, r.tenant_id);
      const msg = appointmentReminder.handler({
        clinic_name: clinic.name,
        clinic_address: clinic.address,
        clinic_phone: clinic.phone,
        doctor_name: r.doctor_name || 'shifokor',
        doctor_spec: r.doctor_spec,
        service_name: r.service_name && serviceLabel(r.service_name),
        scheduled_at: new Date(r.scheduled_at).toISOString(),
        hours_before: 24,
      });
      await sendPatientNotification(pool, {
        tenantId: r.tenant_id, patientId: r.patient_id,
        kind: 'reminder_24h', message: msg.message,
        telegramId: r.telegram_id, appointmentId: r.id,
      });
    } catch (e) {
      console.warn('[CRON reminder_24h]', r.id, e.message);
    }
  }
  if (rows.length) console.log(`[CRON reminder_24h] ${rows.length} ta ko'rildi`);
}

export async function tickFollowUps({ now = new Date(), pool = getPlatformPool() } = {}) {
  if (isQuietHour(now)) return;
  // 6-8 kun oldin chiqarilgan bemorlar
  const { rows } = await pool.query(`
    SELECT adm.id AS admission_id, adm.tenant_id, adm.patient_id,
           adm.attending_doctor_name AS doctor_name,
           adm.diagnosis_final,
           p.telegram_id,
           p.first_name || ' ' || COALESCE(p.last_name, '') AS patient_name
    FROM admissions adm
    JOIN patients p ON p.id = adm.patient_id AND p.tenant_id = adm.tenant_id
    JOIN tenants t ON t.id = adm.tenant_id AND t.status = 'active'
    WHERE adm.status = 'discharged'
      AND p.telegram_id IS NOT NULL
      AND adm.discharge_date BETWEEN $1::timestamptz - INTERVAL '8 days' AND $1::timestamptz - INTERVAL '6 days'
      AND NOT EXISTS (
        SELECT 1 FROM patient_notifications n
        WHERE n.admission_id = adm.id AND n.kind = 'follow_up_7d'
      )
    LIMIT 100
  `, [now]);

  for (const r of rows) {
    try {
      const clinic = await fetchClinicInfo(pool, r.tenant_id);
      const msg = followUpScheduler.handler({
        clinic_name: clinic.name,
        patient_name: r.patient_name?.trim() || 'bemor',
        doctor_name: r.doctor_name || undefined,
        diagnosis_final: r.diagnosis_final || undefined,
      });
      await sendPatientNotification(pool, {
        tenantId: r.tenant_id, patientId: r.patient_id,
        kind: 'follow_up_7d', message: msg.message,
        telegramId: r.telegram_id, admissionId: r.admission_id,
      });
    } catch (e) {
      console.warn('[CRON follow_up_7d]', r.admission_id, e.message);
    }
  }
  if (rows.length) console.log(`[CRON follow_up_7d] ${rows.length} ta ko'rildi`);
}

// Bemor kelmagan bronni "no_show"ga o'tkazadi — faqat KUN TUGAGACH.
// no_show bronga check-in qilib bo'lmaydi, shuning uchun kun davomida
// belgilansa, kechikib kelgan bemor qabulga kira olmay qolardi.
// To'langan bronga tegilmaydi: bemor kelgan, lekin "keldi" bosilmagan
// bo'lishi mumkin. 2 kundan eski bronlarga ham tegilmaydi (eski ma'lumotni
// ommaviy o'zgartirib yubormaslik uchun).
export async function tickNoShow({ now = new Date(), pool = getPlatformPool() } = {}) {
  const { rows } = await pool.query(`
    UPDATE appointments
       SET status = 'no_show'
     WHERE status IN ('scheduled', 'confirmed')
       AND arrived_at IS NULL
       AND payment_status IS DISTINCT FROM 'paid'
       AND (scheduled_at AT TIME ZONE 'Asia/Tashkent')::date < ($1::timestamptz AT TIME ZONE 'Asia/Tashkent')::date
       AND scheduled_at > $1::timestamptz - INTERVAL '2 days'
     RETURNING id
  `, [now]);
  if (rows.length) console.log(`[CRON no_show] ${rows.length} ta bron belgilandi`);
}

async function tick() {
  try { await tickAppointmentReminders(); } catch (e) { console.warn('[CRON tick reminders]', e.message); }
  try { await tickFollowUps(); }             catch (e) { console.warn('[CRON tick followups]', e.message); }
  try { await tickNoShow(); }                catch (e) { console.warn('[CRON tick no_show]', e.message); }
}

export function startPatientReminderCron() {
  if (started) return;
  started = true;
  // Boshlanish paytida 30s kutamiz (server tayyor bo'lsin)
  setTimeout(() => {
    tick();
    setInterval(tick, TICK_MS);
    console.log(`[CRON] Bemor xabarnomalari — har ${TICK_MS / 60000} daqiqada`);
  }, 30_000);
}
