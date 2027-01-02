// ============================================================
// Call-markaz — telefon stansiyasi (Asterisk) hodisalarini qo'ng'iroq
// yozuviga aylantirish.
//
// Hodisalar tarmoq orqali keladi: tartibi buzilishi, takrorlanishi yoki
// bittasi yo'qolishi mumkin. Shuning uchun har hodisa mustaqil yoziladi
// (upsert) va birinchi kelgan vaqt o'zgarmaydi.
// ============================================================
import { normalizePhone } from './patient-store.js';

export const EVENTS = ['started', 'choice', 'queued', 'answered', 'ended'];
export const CHOICES = ['qabul', 'narx', 'manzil'];

/** Raqam yashirilgan ("anonymous") yoki ichki raqam ("101") bo'lsa — null */
export function callerPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length < 9 || digits.length > 15) return null;
  // Operatorlar mahalliy ko'rinishda ham yuboradi: 8 90 123 45 67
  return normalizePhone(digits.length === 10 && digits.startsWith('8') ? digits.slice(1) : digits);
}

/**
 * Qo'ng'iroq yakuni:
 *   answered — xodim javob bergan
 *   aziza    — Aziza suhbatni oxiriga yetkazgan (yozdi yoki savoliga javob berdi)
 *   info     — bemor narx yoki manzilni eshitib, xodimni kutmay qo'ygan
 *   missed   — qolgan hammasi; registratura qayta qo'ng'iroq qilishi kerak
 */
export function callOutcome({ answered_at, queued_at, choice, ai_next, appointment_id }) {
  if (answered_at) return 'answered';
  // Yozib bo'lgach go'shakni qo'ysa ham ish bitgan; yozilmay uzilsa — qayta qo'ng'iroq kerak
  if (!queued_at && (ai_next === 'tamom' || appointment_id)) return 'aziza';
  if (!queued_at && (choice === 'narx' || choice === 'manzil')) return 'info';
  return 'missed';
}

export async function recordEvent(pool, tenantId, { call_id, event, from, choice, ext }) {
  const phone = callerPhone(from);
  const at = (name) => (event === name ? 'NOW()' : 'NULL');
  const { rows: [call] } = await pool.query(
    `INSERT INTO phone_calls AS c
       (tenant_id, external_id, phone, choice, answered_ext, queued_at, answered_at, ended_at)
     VALUES ($1, $2, $3, $4, $5, ${at('queued')}, ${at('answered')}, ${at('ended')})
     ON CONFLICT (tenant_id, external_id) DO UPDATE SET
       phone        = COALESCE(c.phone, EXCLUDED.phone),
       choice       = COALESCE(EXCLUDED.choice, c.choice),
       answered_ext = COALESCE(c.answered_ext, EXCLUDED.answered_ext),
       queued_at    = COALESCE(c.queued_at, EXCLUDED.queued_at),
       answered_at  = COALESCE(c.answered_at, EXCLUDED.answered_at),
       ended_at     = COALESCE(c.ended_at, EXCLUDED.ended_at)
     RETURNING *`,
    [tenantId, call_id, phone, choice || null, ext || null]
  );

  if (call.ended_at) {
    call.outcome = callOutcome(call);
    await pool.query('UPDATE phone_calls SET outcome = $3 WHERE tenant_id = $1 AND id = $2',
      [tenantId, call.id, call.outcome]);
  }
  // Bemor o'zi qayta qo'ng'iroq qilib xodim bilan gaplashdi — eski javobsizlari yopiladi
  if (event === 'answered') await closeMissed(pool, tenantId, call.phone, "Bemor o'zi qayta qo'ng'iroq qildi");
  return call;
}

/** Shu raqamning eski javobsiz qo'ng'iroqlarini "hal bo'ldi" deb yopadi */
export async function closeMissed(pool, tenantId, phone, by) {
  if (!phone) return;
  await pool.query(
    `UPDATE phone_calls SET callback_at = NOW(), callback_by = $3
      WHERE tenant_id = $1 AND phone = $2 AND outcome = 'missed' AND callback_at IS NULL`,
    [tenantId, phone, by]);
}
