// ============================================================
// Aziza suhbatini qo'ng'iroq yozuviga bog'lash: holat va matn bazada turadi,
// mantiq aziza-phone.js da. Bron registratura ishlatadigan yadro orqali.
// ============================================================
import { randomUUID } from 'node:crypto';
import { step } from './aziza-phone.js';
import { callerPhone, closeMissed, recordEvent } from './phone-calls.js';
import { loadCatalog, todayInTashkent } from './voice-booking.js';

const KEEP_DAYS = 30;
const MAX_TURNS = 60; // cheksiz suhbat bo'lmasin
const PAUSE = { phone: 1.4, name: 1, service: 0.9 };
const busy = new Set(); // bitta qo'ng'iroqda bir vaqtda bitta so'rov

/** Stansiya Azizaga ulashdan oldin chaqiradi → suhbat raqami (UUID) */
export async function azizaStart(pool, tenantId, { call_id, from }) {
  const call = await recordEvent(pool, tenantId, { call_id, event: 'choice', choice: 'qabul', from });
  const id = call.ai_id || randomUUID();
  await pool.query('UPDATE phone_calls SET ai_id = $3, ai_at = NOW() WHERE tenant_id = $1 AND id = $2', [tenantId, call.id, id]);
  // Eski suhbat matnlari shu yerda tozalanadi — alohida vazifa kerak emas
  pool.query(
    `UPDATE phone_calls SET ai_transcript = NULL, ai_state = NULL
      WHERE tenant_id = $1 AND ai_transcript IS NOT NULL AND started_at < NOW() - make_interval(days => $2)`,
    [tenantId, KEEP_DAYS]).catch((e) => console.warn('[AZIZA] tozalash:', e.message));
  return id;
}

/** Aziza gaplashib bo'lgach stansiya so'raydi: 'tamom', 'xodim' (o'zi ulayman dedi) yoki 'uzildi' */
export async function azizaNext(pool, tenantId, { call_id }) {
  const { rows: [c] } = await pool.query(
    'SELECT ai_next FROM phone_calls WHERE tenant_id = $1 AND external_id = $2', [tenantId, call_id]);
  return ['tamom', 'xodim'].includes(c?.ai_next) ? c.ai_next : 'uzildi';
}

/** handleCreate() Express javobini kutadi — natijani ushlab qolamiz */
async function book(core, req, tenantId, form) {
  const result = { status: 200, body: null };
  const res = {
    headersSent: false,
    status(code) { result.status = code; return this; },
    json(body) { result.body = body; return this; },
  };
  await core.handleCreate(req, res, tenantId, {
    patient_name: form.name, phone: form.phone, doctor_id: form.slot_doctor, service_id: form.service_id,
    scheduled_at: form.at, payment_method: 'cashier', source: 'call',
  });
  if (result.status === 201) return { ok: true, id: result.body.appointment.id };
  return { ok: false, taken: result.status === 409 };
}

export async function azizaTurn(pool, core, req, tenantId, { ai_id, event, text }) {
  if (busy.has(ai_id)) return null;
  busy.add(ai_id);
  try {
    const { rows: [call] } = await pool.query(
      `SELECT c.id, c.phone, c.ai_state, COALESCE(c.ai_transcript, '[]'::jsonb) AS lines, t.address
         FROM phone_calls c JOIN tenants t ON t.id = c.tenant_id
        WHERE c.tenant_id = $1 AND c.ai_id = $2 AND c.ended_at IS NULL`, [tenantId, ai_id]);
    if (!call) return null;

    let appointmentId = null;
    const env = {
      catalog: await loadCatalog(pool, tenantId),
      phone: callerPhone(call.phone),
      today: todayInTashkent(),
      address: call.address,
      slots: async (doctorId, date, serviceId) =>
        (await core.computeSlots(tenantId, doctorId, date, [serviceId])).body.slots || [],
      book: async (form) => {
        const r = await book(core, req, tenantId, form);
        if (r.ok) appointmentId = r.id;
        return r;
      },
    };
    let out = await step(call.ai_state || {}, { event, text }, env);
    if (call.lines.length > MAX_TURNS * 2) out = { ...out, next: 'xodim', say: 'Hozir sizni xodimimizga ulayman.' };

    const now = new Date().toISOString();
    const lines = [...call.lines];
    if (event === 'say' && text) lines.push({ who: 'bemor', text, at: now });
    lines.push({ who: 'aziza', text: out.say, at: now });
    await pool.query(
      `UPDATE phone_calls SET ai_state = $3::jsonb, ai_transcript = $4::jsonb, ai_next = $5, ai_at = NOW(),
              appointment_id = COALESCE($6, appointment_id)
        WHERE tenant_id = $1 AND id = $2`,
      [tenantId, call.id, JSON.stringify(out.state), JSON.stringify(lines), out.next, appointmentId]);
    // Raqam va ism aytganda odam to'xtab-to'xtab gapiradi — gap tugashini ko'proq kutamiz
    if (appointmentId) await closeMissed(pool, tenantId, call.phone, 'Aziza qabulga yozdi');
    return { say: out.say, next: out.next, pause: PAUSE[out.state.step] || 0.7 };
  } finally { busy.delete(ai_id); }
}
