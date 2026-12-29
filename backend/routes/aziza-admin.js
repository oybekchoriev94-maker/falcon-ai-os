// ============================================================
// Aziza bilim bazasi — klinika shifokori uchun.
//
// Bemor eshitadigan har bir javobni SHIFOKOR tasdiqlaydi, shuning uchun
// yozish faqat `doctor` (va superadmin) uchun; rahbar ko'radi va savolni
// yopa oladi. Qizil (favqulodda) yozuvlar bu yerdan o'zgarmaydi: ular
// navbatchi guruhga signal yuborishni boshqaradi.
// ============================================================

import { Router } from 'express';
import { safeError } from '../services/safe-error.js';

const isUuid = (v) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(String(v || ''));

export function parseAnswer(body) {
  const title = String(body?.title || '').trim();
  const content = String(body?.content || '').trim();
  const triage = body?.triage_hint === 'yellow' ? 'yellow' : 'green';
  const keywords = [...new Set((Array.isArray(body?.keywords) ? body.keywords : String(body?.keywords || '').split(','))
    .map((k) => String(k).trim().slice(0, 100)).filter(Boolean))].slice(0, 40);
  if (title.length < 5 || title.length > 255) return { error: 'Mavzu 5–255 belgi bo\'lsin' };
  if (content.length < 20 || content.length > 1500) return { error: 'Javob 20–1500 belgi bo\'lsin' };
  return { title, content, triage, keywords };
}

export default function azizaAdminRoutes(pool, checkRole) {
  const router = Router();
  const canRead = checkRole('doctor', 'ceo', 'admin', 'superadmin');
  const canWrite = checkRole('doctor', 'superadmin');
  const tid = (req) => req.user?.tenant_id || req.tenant_id;
  const q = async (sql, params) => (await pool.query(sql, params)).rows;
  const clinicCode = async (req) => (await q('SELECT code FROM tenants WHERE id = $1', [tid(req)]))[0]?.code || tid(req);
  const approver = async (req) => (await q('SELECT name FROM users WHERE id = $1 AND tenant_id = $2', [req.user?.id, tid(req)]))[0]?.name
    || req.user?.username || 'Shifokor';

  router.get('/questions', canRead, async (req, res) => {
    try {
      const items = await q(
        `SELECT id, question, times, first_at, last_at FROM aziza_questions
          WHERE tenant_id = $1 AND status = 'open' ORDER BY times DESC, last_at DESC LIMIT 200`,
        [tid(req)]
      );
      res.json({ success: true, items });
    } catch (e) { safeError(res, e); }
  });

  router.post('/questions/:id/dismiss', canRead, async (req, res) => {
    try {
      if (!isUuid(req.params.id)) return res.status(400).json({ success: false, error: "Noto'g'ri ID" });
      const rows = await q(
        "UPDATE aziza_questions SET status = 'dismissed' WHERE id = $1 AND tenant_id = $2 RETURNING id",
        [req.params.id, tid(req)]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Savol topilmadi' });
      res.json({ success: true });
    } catch (e) { safeError(res, e); }
  });

  router.get('/answers', canRead, async (req, res) => {
    try {
      const items = await q(
        `SELECT id, title, content, keywords, triage_hint, is_active, approved_by_name, approved_at
           FROM aziza_knowledge_base WHERE LOWER(clinic_id) = LOWER($1) ORDER BY title`,
        [await clinicCode(req)]
      );
      res.json({ success: true, items });
    } catch (e) { safeError(res, e); }
  });

  // Yangi javob; `question_id` berilsa, savol yopiladi va aynan shu savol keyin topiladi
  router.post('/answers', canWrite, async (req, res) => {
    try {
      const a = parseAnswer(req.body);
      if (a.error) return res.status(400).json({ success: false, error: a.error });
      let question = null;
      if (req.body?.question_id) {
        if (!isUuid(req.body.question_id)) return res.status(400).json({ success: false, error: "Noto'g'ri savol ID" });
        [question] = await q('SELECT id, question FROM aziza_questions WHERE id = $1 AND tenant_id = $2', [req.body.question_id, tid(req)]);
        if (!question) return res.status(404).json({ success: false, error: 'Savol topilmadi' });
      }
      const keywords = question ? [...new Set([...a.keywords, question.question])] : a.keywords;
      const [item] = await q(
        `INSERT INTO aziza_knowledge_base (clinic_id, category, title, keywords, content, triage_hint, is_active, approved_by_name, approved_at)
         VALUES ($1, 'faq', $2, $3::TEXT[], $4, $5, true, $6, NOW()) RETURNING id, title`,
        [await clinicCode(req), a.title, keywords, a.content, a.triage, await approver(req)]
      );
      if (question) {
        await q("UPDATE aziza_questions SET status = 'answered', kb_id = $1 WHERE id = $2 AND tenant_id = $3", [item.id, question.id, tid(req)]);
      }
      res.status(201).json({ success: true, item });
    } catch (e) { safeError(res, e); }
  });

  router.put('/answers/:id', canWrite, async (req, res) => {
    try {
      if (!isUuid(req.params.id)) return res.status(400).json({ success: false, error: "Noto'g'ri ID" });
      const a = parseAnswer(req.body);
      if (a.error) return res.status(400).json({ success: false, error: a.error });
      const rows = await q(
        `UPDATE aziza_knowledge_base
            SET title = $1, content = $2, keywords = $3::TEXT[], triage_hint = $4, is_active = $5,
                approved_by_name = $6, approved_at = NOW(), updated_at = NOW()
          WHERE id = $7 AND LOWER(clinic_id) = LOWER($8) AND triage_hint IS DISTINCT FROM 'red'
          RETURNING id, title`,
        [a.title, a.content, a.keywords, a.triage, req.body?.is_active !== false, await approver(req), req.params.id, await clinicCode(req)]
      );
      if (!rows.length) return res.status(404).json({ success: false, error: 'Javob topilmadi yoki u favqulodda belgi yozuvi' });
      res.json({ success: true, item: rows[0] });
    } catch (e) { safeError(res, e); }
  });

  return router;
}
