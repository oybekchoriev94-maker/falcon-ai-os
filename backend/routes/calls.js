// ============================================================
// Call-markaz: kiruvchi qo'ng'iroqlar, bemor kartasi, javobsizlar.
//   - Telefon stansiyasi → qurilma tokeni (kind = 'pbx'), faqat yozish
//   - Registratura       → JWT, o'qish va "qayta qo'ng'iroq qildim"
// ============================================================
import { Router } from 'express';
import { z } from 'zod';
import { makeDeviceAuth } from '../services/device-auth.js';
import { serverFail } from '../services/safe-error.js';
import { CHOICES, EVENTS, recordEvent } from '../services/phone-calls.js';
import { azizaNext, azizaStart, azizaTurn } from '../services/aziza-calls.js';

const eventSchema = z.object({
  call_id: z.string().trim().min(1).max(80),
  event: z.enum(EVENTS),
  from: z.string().max(60).optional(),
  choice: z.enum(CHOICES).optional(),
  ext: z.string().regex(/^\w{1,20}$/).optional(),
});
const azizaSchema = z.object({
  ai_id: z.string().uuid(),
  event: z.enum(['start', 'say', 'silence']),
  text: z.string().max(1000).optional(),
});
const callbackSchema = z.object({ note: z.string().trim().max(500).optional() });
const appointmentSchema = z.object({ appointment_id: z.coerce.number().int().positive() });
const uuid = z.string().uuid();

// "ended" hodisasi yo'qolsa, qo'ng'iroq ekranda qotib qolmasin. Stansiya javobsiz
// bemorni ~2 daqiqada qo'yib yuboradi, shuning uchun 5 daqiqadan keyin u javobsiz.
const ACTIVE = `c.ended_at IS NULL AND
  COALESCE(c.answered_at + INTERVAL '1 hour', GREATEST(c.started_at, c.ai_at) + INTERVAL '5 minutes') > NOW()`;
// Ba'zi ko'chirilgan kartalarda telefon "+" siz saqlangan
const SAME_PHONE = (col) => `${col} IN (c.phone, LTRIM(c.phone, '+'))`;
const PATIENT = `
  LEFT JOIN LATERAL (
    SELECT p.id, TRIM(CONCAT_WS(' ', p.last_name, p.first_name)) AS name, p.birth_date, p.medical_record_number
      FROM patients p
     WHERE p.tenant_id = c.tenant_id AND ${SAME_PHONE('p.phone')}
     ORDER BY p.created_at DESC LIMIT 1
  ) pt ON true`;
const COLUMNS = `
  c.id, c.phone, c.choice, c.answered_ext, c.started_at, c.queued_at, c.answered_at, c.ended_at,
  c.ai_transcript, c.ai_next, c.ai_state->>'name' AS ai_name, c.ai_state->>'service_name' AS ai_service,
  c.ai_state->>'date' AS ai_date, c.ai_state->>'time' AS ai_time, c.ai_state->>'reason' AS ai_reason,
  c.callback_at, c.callback_by, c.callback_note, c.appointment_id::text AS appointment_id,
  CASE WHEN c.outcome IS NULL AND NOT (${ACTIVE}) THEN
         CASE WHEN c.answered_at IS NULL THEN 'missed' ELSE 'answered' END
       ELSE c.outcome END AS outcome,
  CASE WHEN pt.id IS NULL THEN NULL ELSE json_build_object(
    'id', pt.id, 'name', pt.name, 'birth_date', pt.birth_date, 'mrn', pt.medical_record_number) END AS patient`;

export default function callsRoutes(pool, authMiddleware, checkRole, platformPool, bookingCore) {
  const router = Router();
  const pbxAuth = makeDeviceAuth(pool, ['pbx'], platformPool || pool);
  const staff = [authMiddleware, checkRole('ceo', 'admin', 'superadmin', 'receptionist')];
  const tid = (req) => req.user.tenant_id;

  router.post('/events', pbxAuth, async (req, res) => {
    const parsed = eventSchema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ success: false, error: 'Hodisa noto\'g\'ri' });
    try {
      await recordEvent(pool, req.deviceTenantId, parsed.data);
      res.json({ success: true });
    } catch (e) { serverFail(res, e, 'Qo\'ng\'iroq hodisasi yozilmadi'); }
  });

  // ---- Aziza (telefonda gaplashadigan yordamchi) ----
  // Javoblar ODDIY MATN: stansiya (Asterisk) JSON o'qiy olmaydi
  const callId = z.object({ call_id: eventSchema.shape.call_id, from: eventSchema.shape.from });
  const plain = (fn) => async (req, res) => {
    const parsed = callId.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).type('text').send('');
    try {
      res.type('text').send(await fn(req.deviceTenantId, parsed.data) || '');
    } catch (e) {
      console.error('[AZIZA]', e.message);
      res.status(500).type('text').send('');
    }
  };
  router.post('/aziza/start', pbxAuth, plain((tenant, d) => azizaStart(pool, tenant, d)));
  router.post('/aziza/next', pbxAuth, plain((tenant, d) => azizaNext(pool, tenant, d)));
  router.post('/aziza/turn', pbxAuth, async (req, res) => {
    const parsed = azizaSchema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ success: false, error: 'So\'rov noto\'g\'ri' });
    try {
      const out = await azizaTurn(pool, bookingCore, req, req.deviceTenantId, parsed.data);
      if (!out) return res.status(404).json({ success: false, error: 'Suhbat topilmadi' });
      res.json({ success: true, ...out });
    } catch (e) { serverFail(res, e, 'Suhbat davom etmadi'); }
  });

  // Hozir davom etayotgan qo'ng'iroqlar + bemorning oxirgi qabullari
  router.get('/live', staff, async (req, res) => {
    try {
      const { rows } = await pool.query(
        `SELECT ${COLUMNS}, COALESCE(ap.list, '[]'::json) AS visits
           FROM phone_calls c ${PATIENT}
           LEFT JOIN LATERAL (
             SELECT json_agg(v ORDER BY v.scheduled_at DESC) AS list FROM (
               SELECT a.scheduled_at, a.doctor_name, a.status
                 FROM appointments a
                WHERE a.tenant_id = c.tenant_id AND a.scheduled_at IS NOT NULL
                  AND (${SAME_PHONE('a.phone')} OR a.patient_id = pt.id)
                ORDER BY a.scheduled_at DESC LIMIT 4) v
           ) ap ON true
          WHERE c.tenant_id = $1 AND ${ACTIVE}
          ORDER BY c.started_at`, [tid(req)]);
      res.json({ success: true, calls: rows });
    } catch (e) { serverFail(res, e, 'Qo\'ng\'iroqlar yuklanmadi'); }
  });

  // ?tab=missed — qayta qo'ng'iroq kutayotganlar; aks holda oxirgi 7 kun
  router.get('/', staff, async (req, res) => {
    try {
      const missed = req.query.tab === 'missed';
      // Yashirin raqamga qayta qo'ng'iroq qilib bo'lmaydi — u faqat umumiy tarixda.
      // Bir bemor 5 marta qo'ng'iroq qilsa ham ro'yxatda bitta qator (oxirgisi) turadi
      const sql = missed
        ? `SELECT * FROM (
             SELECT DISTINCT ON (c.phone) ${COLUMNS},
                    COUNT(*) OVER (PARTITION BY c.phone)::int AS attempts
               FROM phone_calls c ${PATIENT}
              WHERE c.tenant_id = $1 AND c.phone IS NOT NULL AND c.callback_at IS NULL AND c.answered_at IS NULL
                AND (c.outcome = 'missed' OR (c.outcome IS NULL AND NOT (${ACTIVE})))
                AND c.started_at > NOW() - INTERVAL '14 days'
              ORDER BY c.phone, c.started_at DESC) m
           ORDER BY started_at DESC LIMIT 200`
        : `SELECT ${COLUMNS}, 1 AS attempts
             FROM phone_calls c ${PATIENT}
            WHERE c.tenant_id = $1 AND NOT (${ACTIVE}) AND c.started_at > NOW() - INTERVAL '7 days'
            ORDER BY c.started_at DESC LIMIT 200`;
      const { rows } = await pool.query(sql, [tid(req)]);
      const { rows: [stats] } = await pool.query(
        `SELECT COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE answered_at IS NOT NULL OR outcome = 'aziza')::int AS answered,
                COUNT(*) FILTER (WHERE outcome = 'missed' OR (outcome IS NULL AND answered_at IS NULL AND NOT (${ACTIVE})))::int AS missed,
                COUNT(appointment_id)::int AS booked
           FROM phone_calls c
          WHERE tenant_id = $1
            AND started_at >= date_trunc('day', NOW() AT TIME ZONE 'Asia/Tashkent') AT TIME ZONE 'Asia/Tashkent'`,
        [tid(req)]);
      res.json({ success: true, calls: rows, stats });
    } catch (e) { serverFail(res, e, 'Qo\'ng\'iroqlar yuklanmadi'); }
  });

  // Qayta qo'ng'iroq qilindi — shu raqamning hamma javobsiz qo'ng'irog'i yopiladi
  router.post('/:id/callback', staff, async (req, res) => {
    const parsed = callbackSchema.safeParse(req.body || {});
    if (!parsed.success || !uuid.safeParse(req.params.id).success) {
      return res.status(400).json({ success: false, error: 'Noto\'g\'ri ma\'lumot' });
    }
    try {
      const { rowCount } = await pool.query(
        `UPDATE phone_calls c SET callback_at = NOW(), callback_by = $3, callback_note = $4
           FROM phone_calls t
          WHERE t.tenant_id = $1 AND t.id = $2 AND c.tenant_id = $1
            AND (c.id = t.id OR c.phone = t.phone)
            AND c.answered_at IS NULL AND c.callback_at IS NULL AND c.started_at <= t.started_at`,
        [tid(req), req.params.id, req.user.full_name || req.user.username || 'Xodim', parsed.data.note || null]);
      if (!rowCount) return res.status(404).json({ success: false, error: 'Qo\'ng\'iroq topilmadi yoki allaqachon yopilgan' });
      res.json({ success: true, closed: rowCount });
    } catch (e) { serverFail(res, e, 'Belgilab bo\'lmadi'); }
  });

  // Qo'ng'iroq qabulga aylandi (bronni /api/booking/create yaratadi)
  router.post('/:id/appointment', staff, async (req, res) => {
    const parsed = appointmentSchema.safeParse(req.body || {});
    if (!parsed.success || !uuid.safeParse(req.params.id).success) {
      return res.status(400).json({ success: false, error: 'Noto\'g\'ri ma\'lumot' });
    }
    try {
      const { rowCount } = await pool.query(
        `UPDATE phone_calls SET appointment_id = a.id,
                callback_at = CASE WHEN answered_at IS NULL THEN COALESCE(callback_at, NOW()) ELSE callback_at END,
                callback_by = CASE WHEN answered_at IS NULL THEN COALESCE(callback_by, $4) ELSE callback_by END
           FROM appointments a
          WHERE phone_calls.tenant_id = $1 AND phone_calls.id = $2 AND a.tenant_id = $1 AND a.id = $3`,
        [tid(req), req.params.id, parsed.data.appointment_id, req.user.full_name || req.user.username || 'Xodim']);
      if (!rowCount) return res.status(404).json({ success: false, error: 'Qo\'ng\'iroq yoki qabul topilmadi' });
      res.json({ success: true });
    } catch (e) { serverFail(res, e, 'Bog\'lab bo\'lmadi'); }
  });

  return router;
}
