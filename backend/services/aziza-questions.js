// Aziza javob topa olmagan savollar. Shifokor ularga javob yozib, bilim
// bazasini boyitadi (backend/routes/aziza-admin.js).
//
// ANONIM: kim so'ragani saqlanmaydi, matndagi telefon/hujjat raqamlari yashiriladi.
import { fold } from './voice-booking.js';

const MAX_OPEN = 1000; // ochiq manzil: to'ldirib tashlanmasin

export const maskNumbers = (text) => String(text || '').replace(/\+?\d(?:[\s()-]*\d){5,}/g, '•••');

export async function saveUnanswered(pool, tenantId, message) {
  const question = maskNumbers(message).replace(/\s+/g, ' ').trim().slice(0, 300);
  const norm = fold(question).slice(0, 200);
  if (norm.replace(/[^a-z]/g, '').length < 4) return;
  await pool.query(
    `INSERT INTO aziza_questions (tenant_id, norm, question)
     SELECT $1, $2, $3
      WHERE (SELECT COUNT(*) FROM aziza_questions WHERE tenant_id = $1 AND status = 'open') < ${MAX_OPEN}
         OR EXISTS (SELECT 1 FROM aziza_questions WHERE tenant_id = $1 AND norm = $2)
     ON CONFLICT (tenant_id, norm) DO UPDATE
        SET times = aziza_questions.times + 1, last_at = NOW(),
            status = CASE WHEN aziza_questions.status = 'answered' THEN 'open' ELSE aziza_questions.status END`,
    [tenantId, norm, question]
  );
}
