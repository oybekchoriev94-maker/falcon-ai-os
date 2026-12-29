// ============================================================
// Navbat yaqinlashganda Telegram orqali xabar — bemor TV ekraniga
// tikilib o'tirmasin, kafega chiqib, xabar kelganda qaytsin.
//
// Faqat: check-in qilgan (arrived_at bor), Telegram orqali bog'langan
// (patients.telegram_id bor) bemorlarga, va faqat BIR MARTA (dedupe —
// patient_notifications unique(appointment_id, kind)).
//
// Navbat tez o'zgarishi mumkin bo'lgani uchun bu alohida, TEZROQ tsiklda
// yuradi (patient-reminders.js'dagi 15 daqiqalik tsikldan farqli).
// ============================================================

import { getPlatformPool } from '../db.js';
import { sendPatientNotification } from '../services/notifications.js';
import { plain } from '../../ai/agents/patient-notify.js';

const TICK_MS = 60 * 1000; // 1 daqiqa
// Shuncha kishi qolganda ogohlantiramiz (0 = navbatdagi keyingi, 1 = undan keyingi)
const NOTIFY_AT_POSITION = 1;
let started = false;

/**
 * Har shifokor navbatida ogohlantiriladigan bemor (SOF).
 * `rows` — kelgan BARCHA bemorlar, kelish tartibida: Telegrami yo'q yoki xabar
 * olganlar ham sanaladi, aks holda o'rin noto'g'ri chiqib, xabar hammaga ketardi.
 */
export function pickApproaching(rows) {
  const groups = new Map();
  for (const r of rows) {
    if (r.status === 'in_progress') continue; // qabulda
    const key = `${r.tenant_id}|${r.doctor_id || r.doctor_name}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  return [...groups.values()]
    .map((list) => list[NOTIFY_AT_POSITION])
    .filter((r) => r && r.telegram_id && !r.notified);
}

export async function tickQueueNotify({ now = new Date(), pool = getPlatformPool() } = {}) {
  // Cron'da tenant konteksti yo'q — RLS ostida oddiy pool hech narsa ko'rmaydi
  const { rows } = await pool.query(`
    SELECT a.id AS appointment_id, a.tenant_id, a.patient_id, a.doctor_id, a.doctor_name,
           a.status, p.telegram_id,
           EXISTS (SELECT 1 FROM patient_notifications n
                    WHERE n.appointment_id = a.id AND n.kind = 'queue_approaching') AS notified
      FROM appointments a
      JOIN tenants t ON t.id = a.tenant_id AND t.status = 'active'
      LEFT JOIN patients p ON p.id = a.patient_id AND p.tenant_id = a.tenant_id
     WHERE a.arrived_at IS NOT NULL
       AND a.status IN ('scheduled', 'confirmed', 'in_progress')
       AND (a.scheduled_at AT TIME ZONE 'Asia/Tashkent')::date = ($1::timestamptz AT TIME ZONE 'Asia/Tashkent')::date
     ORDER BY a.arrived_at, a.scheduled_at
  `, [now]);

  for (const r of pickApproaching(rows)) {
    const who = r.doctor_name ? `👨‍⚕️ ${plain(r.doctor_name)}\n` : '';
    const msg = `⏳ Navbatingiz yaqinlashmoqda!\n\n${who}Sizdan oldin ${NOTIFY_AT_POSITION} kishi qoldi. Kutish zaliga o'ting.`;
    try {
      await sendPatientNotification(pool, {
        tenantId: r.tenant_id, patientId: r.patient_id,
        kind: 'queue_approaching', message: msg,
        telegramId: r.telegram_id, appointmentId: r.appointment_id,
      });
    } catch (e) {
      console.warn('[CRON queue_approaching]', r.appointment_id, e.message);
    }
  }
}

async function tick() {
  try { await tickQueueNotify(); } catch (e) { console.warn('[CRON queue-notify tick]', e.message); }
}

export function startQueueNotifyCron() {
  if (started) return;
  started = true;
  setTimeout(() => {
    tick();
    setInterval(tick, TICK_MS);
    console.log(`[CRON] Navbat ogohlantirishi — har ${TICK_MS / 1000}s`);
  }, 30_000);
}
