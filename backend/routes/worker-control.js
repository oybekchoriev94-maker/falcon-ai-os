// ============================================================
// Falcon AI OS — Xodim nazorati API (kamera + Face ID + smena)
//
// Roadmap modullari 4/5. Qoida: kamera = DALIL, jazo emas.
// Hisobotlar rahbarga ko'rsatiladi, qaror odamda.
//
// Manbalar: attendance_events (Face ID), vision_events (Edge),
// staff_shifts (kutilayotgan jadval), vision_zone_rules (zonalar).
// ============================================================
import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { q, qGet } from '../db.js';
import { authMiddleware, validate } from '../shared.js';
import { requirePermission } from '../rbac.js';
import { serverFail } from '../services/safe-error.js';
import {
  buildCameraOverview, buildDailyReport, buildZonePresence, detectPresenceAlerts,
  detectZoneAlerts, staffSubjectRef,
} from '../services/worker-control.js';
import { DvrSnapshotError, fetchDvrSnapshot } from '../services/dvr-snapshot.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const shiftSchema = z.object({
  staff_name: z.string().trim().min(2).max(120),
  doctor_id: z.string().uuid().optional(),
  shift_date: z.string().regex(DATE_RE, "shift_date: 'YYYY-MM-DD'"),
  start_time: z.string().regex(TIME_RE, "start_time: 'HH:MM'"),
  end_time: z.string().regex(TIME_RE, "end_time: 'HH:MM'"),
  grace_minutes: z.number().int().min(0).max(120).default(15),
});

const zoneRuleSchema = z.object({
  zone_id: z.string().trim().min(3).max(64),
  rule_type: z.enum(['after_hours', 'restricted', 'presence_required']),
  allowed_start: z.string().regex(TIME_RE).optional(),
  allowed_end: z.string().regex(TIME_RE).optional(),
  severity: z.enum(['info', 'warning', 'critical']).default('warning'),
});

function dateParam(req, res) {
  const date = req.query.date && String(req.query.date);
  if (!date || !DATE_RE.test(date)) {
    res.status(400).json({ error: "date parametri kerak va 'YYYY-MM-DD' formatda bo'lishi shart" });
    return null;
  }
  return date;
}

// ─── Jonli kadr yordamchilari ───────────────────────────────────────────────
const SNAPSHOT_TTL_MS = 2000;       // bir nechta ko'ruvchi bitta DVR so'roviga ulashadi
const AUDIT_VIEW_WINDOW_MS = 10 * 60 * 1000;
const snapshotCache = new Map();    // key -> { at, promise }
const auditSeen = new Map();        // key -> epoch ms

function shouldAuditView(tenant, userId, cameraId) {
  const key = `${tenant}:${userId}:${cameraId}`;
  const now = Date.now();
  const last = auditSeen.get(key);
  if (last && now - last < AUDIT_VIEW_WINDOW_MS) return false;
  auditSeen.set(key, now);
  if (auditSeen.size > 5000) {
    for (const [k, t] of auditSeen) if (now - t > AUDIT_VIEW_WINDOW_MS) auditSeen.delete(k);
  }
  return true;
}

function forgetAuditView(tenant, userId, cameraId) {
  auditSeen.delete(`${tenant}:${userId}:${cameraId}`);
}

function getSnapshot(key, loader) {
  const now = Date.now();
  const hit = snapshotCache.get(key);
  if (hit && now - hit.at < SNAPSHOT_TTL_MS) return hit.promise;
  const promise = loader();
  snapshotCache.set(key, { at: now, promise });
  promise.catch(() => snapshotCache.delete(key)); // xato keshlanmaydi
  return promise;
}

export default function workerControlRoutes() {
  const router = Router();

  // GET /api/workers/attendance?date=YYYY-MM-DD — kunlik davomat hisoboti
  router.get('/attendance', authMiddleware, requirePermission('staff.read'), async (req, res) => {
    const date = dateParam(req, res);
    if (!date) return;
    try {
      const shifts = await q(
        `SELECT staff_name, doctor_id, shift_date, start_time, end_time, grace_minutes
         FROM staff_shifts WHERE tenant_id = $1 AND shift_date = $2 ORDER BY start_time`,
        [req.user.tenant_id, date]
      );
      const attendance = await q(
        `SELECT person_name, direction, occurred_at, confidence
         FROM attendance_events
         WHERE tenant_id = $1
           AND occurred_at >= $2::timestamp - interval '2 hours'
           AND occurred_at <  $2::timestamp + interval '30 hours'`,
        [req.user.tenant_id, date]
      );
      // Kamera dalillari (subject_ref 'staff:...' bilan belgilanadi)
      const vision = await q(
        `SELECT subject_ref, occurred_at FROM vision_events
         WHERE tenant_id = $1 AND subject_ref LIKE 'staff:%'
           AND occurred_at >= $2::timestamp - interval '2 hours'
           AND occurred_at <  $2::timestamp + interval '30 hours'`,
        [req.user.tenant_id, date]
      );
      res.json({ success: true, date, ...buildDailyReport(shifts, attendance, vision) });
    } catch (e) {
      serverFail(res, e, 'Davomat hisobotini olib bo\'lmadi');
    }
  });

  // GET /api/workers/alerts?date=YYYY-MM-DD — zona buzilish signallari
  router.get('/alerts', authMiddleware, requirePermission('staff.read'), async (req, res) => {
    const date = dateParam(req, res);
    if (!date) return;
    try {
      const rules = await q(
        'SELECT zone_id, rule_type, allowed_start, allowed_end, severity, enabled FROM vision_zone_rules WHERE tenant_id = $1',
        [req.user.tenant_id]
      );
      const events = await q(
        `SELECT id, zone_id, subject_ref, camera_id, occurred_at FROM vision_events
         WHERE tenant_id = $1
           AND occurred_at >= $2::timestamp - interval '2 hours'
           AND occurred_at <  $2::timestamp + interval '30 hours'`,
        [req.user.tenant_id, date]
      );
      const shifts = await q(
        `SELECT staff_name, shift_date, start_time FROM staff_shifts
         WHERE tenant_id = $1 AND shift_date = $2`,
        [req.user.tenant_id, date]
      );
      const zoneAlerts = detectZoneAlerts(events, rules);
      const missing = detectPresenceAlerts(shifts, rules, buildZonePresence(events));
      const alerts = [...missing, ...zoneAlerts]
        .sort((a, b) => new Date(b.occurred_at) - new Date(a.occurred_at));
      res.json({ success: true, date, total: alerts.length, alerts });
    } catch (e) {
      serverFail(res, e, 'Signallarni olib bo\'lmadi');
    }
  });

  // GET /api/v1/workers/cameras?hours=24 — Vision Edge nazorat paneli:
  // node holati, kamera salomatligi, zonalar faolligi, signallar, so'nggi hodisalar
  router.get('/cameras', authMiddleware, requirePermission('staff.read'), async (req, res) => {
    const hours = Math.min(72, Math.max(1, Number.parseInt(req.query.hours, 10) || 24));
    const now = new Date();
    const since = new Date(now.getTime() - hours * 3600 * 1000).toISOString();
    const tenant = req.user.tenant_id;
    try {
      const [nodes, cameraRows, hourlyRows, recent, rules] = await Promise.all([
        q(`SELECT node_id, status, software_version, cameras, last_seen_at
           FROM edge_nodes WHERE tenant_id = $1
           ORDER BY (status = 'active') DESC, last_seen_at DESC NULLS LAST LIMIT 1`, [tenant]),
        q(`SELECT camera_id, zone_id, count(*)::int AS events, max(occurred_at) AS last_event_at
           FROM vision_events WHERE tenant_id = $1 AND occurred_at >= $2
           GROUP BY camera_id, zone_id`, [tenant, since]),
        q(`SELECT zone_id, date_trunc('hour', occurred_at) AS hour, count(*)::int AS count
           FROM vision_events WHERE tenant_id = $1 AND occurred_at >= $2
           GROUP BY zone_id, date_trunc('hour', occurred_at)`, [tenant, since]),
        q(`SELECT camera_id, zone_id, event_type, confidence, occurred_at
           FROM vision_events WHERE tenant_id = $1 AND occurred_at >= $2
           ORDER BY occurred_at DESC, id DESC LIMIT 30`, [tenant, since]),
        q(`SELECT zone_id, rule_type, allowed_start, allowed_end, severity, enabled
           FROM vision_zone_rules WHERE tenant_id = $1 AND enabled = true`, [tenant]),
      ]);

      // Signal faqat after_hours/restricted qoidali zonalar uchun hisoblanadi
      const alertZones = [...new Set(
        rules.filter((r) => r.rule_type !== 'presence_required').map((r) => r.zone_id)
      )];
      const alertEvents = alertZones.length
        ? await q(
          `SELECT id, zone_id, subject_ref, camera_id, occurred_at
           FROM vision_events
           WHERE tenant_id = $1 AND occurred_at >= $2 AND zone_id = ANY($3::text[])
           ORDER BY occurred_at DESC LIMIT 2000`,
          [tenant, since, alertZones]
        )
        : [];
      const alerts = detectZoneAlerts(alertEvents, rules).slice(0, 30);

      res.json({
        success: true,
        hours,
        generated_at: now.toISOString(),
        ...buildCameraOverview({
          node: nodes[0] ?? null, cameraRows, hourlyRows, recent, rules, alerts, now, hours,
        }),
      });
    } catch (e) {
      serverFail(res, e, 'Kamera nazorati ma\'lumotini olib bo\'lmadi');
    }
  });

  // GET /api/v1/workers/cameras/:cameraId/snapshot — jonli kadr (rahbar: ceo/admin).
  // Kadr DVR dan so'rov bo'yicha olinadi, SAQLANMAYDI. Ko'rish auditga yoziladi.
  router.get('/cameras/:cameraId/snapshot', authMiddleware, requirePermission('staff.manage'), async (req, res) => {
    const cameraId = String(req.params.cameraId || '');
    if (!/^[a-z0-9][a-z0-9_-]{2,63}$/.test(cameraId)) {
      return res.status(400).json({ success: false, error: 'camera_id yaroqsiz' });
    }
    const user = process.env.DVR_USER;
    const password = process.env.DVR_PASSWORD;
    if (!user || !password) {
      return res.status(503).json({
        success: false, code: 'DVR_NOT_CONFIGURED',
        error: 'Jonli ko\'rish sozlanmagan (DVR_USER/DVR_PASSWORD)',
      });
    }
    const tenant = req.user.tenant_id;
    try {
      const [node] = await q(
        `SELECT cameras FROM edge_nodes WHERE tenant_id = $1
         ORDER BY (status = 'active') DESC, last_seen_at DESC NULLS LAST LIMIT 1`, [tenant]
      );
      const cam = (Array.isArray(node?.cameras) ? node.cameras : []).find((c) => c.camera_id === cameraId);
      if (!cam || cam.enabled === false || !cam.source_host) {
        return res.status(404).json({ success: false, error: 'Kamera topilmadi yoki ko\'rish mumkin emas' });
      }

      // Audit: har ko'rish sessiyasi (foydalanuvchi + kamera, 10 daqiqada bir marta). Yozib bo'lmasa ko'rsatmaymiz.
      const viewerId = req.user.id || req.user.staff_id;
      if (shouldAuditView(tenant, viewerId, cameraId)) {
        try {
          await q(
            `INSERT INTO audit_logs (tenant_id, user_id, user_name, action, resource, details, ip_address, created_at)
             VALUES ($1, $2, $3, 'VIEW camera.snapshot', $4, $5, $6, NOW())`,
            [
              tenant,
              req.user.id || req.user.staff_id || 'unknown',
              req.user.name || req.user.username || 'unknown',
              `camera:${cameraId}`,
              JSON.stringify({ zone_id: cam.zone_id, camera_id: cameraId }),
              req.ip || req.headers['x-forwarded-for'] || null,
            ]
          );
        } catch (auditErr) {
          forgetAuditView(tenant, viewerId, cameraId); // audit yozilmasa ko'rsatmaymiz
          throw auditErr;
        }
      }

      const jpeg = await getSnapshot(`${tenant}:${cameraId}`, () => fetchDvrSnapshot({
        host: cam.source_host, channel: cam.channel, user, password,
      }));
      res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store, private' });
      return res.send(jpeg);
    } catch (e) {
      if (e instanceof DvrSnapshotError) {
        return res.status(e.status).json({ success: false, code: e.code, error: e.message });
      }
      return serverFail(res, e, 'Kamera kadrini olib bo\'lmadi');
    }
  });

  // GET /api/workers/presence?date=YYYY-MM-DD — xodimlarning zona-faolligi
  router.get('/presence', authMiddleware, requirePermission('staff.read'), async (req, res) => {
    const date = dateParam(req, res);
    if (!date) return;
    try {
      const events = await q(
        `SELECT zone_id, subject_ref, occurred_at FROM vision_events
         WHERE tenant_id = $1 AND subject_ref LIKE 'staff:%'
           AND occurred_at >= $2::timestamp - interval '2 hours'
           AND occurred_at <  $2::timestamp + interval '30 hours'`,
        [req.user.tenant_id, date]
      );
      // subject_ref → xodim ismi: smena jadvali + faol xodimlar ro'yxati
      const [shiftNames, staffNames] = await Promise.all([
        q('SELECT DISTINCT staff_name FROM staff_shifts WHERE tenant_id = $1 AND shift_date = $2',
          [req.user.tenant_id, date]),
        q('SELECT full_name FROM staff_members WHERE tenant_id = $1 AND is_active = true',
          [req.user.tenant_id]),
      ]);
      const names = new Map();
      for (const n of [...shiftNames.map((s) => s.staff_name), ...staffNames.map((s) => s.full_name)]) {
        const ref = staffSubjectRef(n);
        if (ref && !names.has(ref)) names.set(ref, n);
      }
      const presence = buildZonePresence(events)
        .map((p) => ({ ...p, staff_name: names.get(p.subject_ref) || null }));
      res.json({ success: true, date, total: presence.length, presence });
    } catch (e) {
      serverFail(res, e, 'Zona faolligini olib bo\'lmadi');
    }
  });

  // ─── Smena jadvali ─────────────────────────────────────────────────
  router.get('/shifts', authMiddleware, requirePermission('staff.read'), async (req, res) => {
    const from = req.query.from && DATE_RE.test(String(req.query.from)) ? String(req.query.from) : null;
    const to = req.query.to && DATE_RE.test(String(req.query.to)) ? String(req.query.to) : null;
    try {
      let sql = `SELECT id, staff_name, doctor_id, shift_date, start_time, end_time, grace_minutes
                 FROM staff_shifts WHERE tenant_id = $1`;
      const params = [req.user.tenant_id];
      if (from) { params.push(from); sql += ` AND shift_date >= $${params.length}`; }
      if (to) { params.push(to); sql += ` AND shift_date <= $${params.length}`; }
      sql += ' ORDER BY shift_date, start_time LIMIT 500';
      res.json({ success: true, shifts: await q(sql, params) });
    } catch (e) {
      serverFail(res, e, 'Smenalarni o\'qib bo\'lmadi');
    }
  });

  router.post('/shifts', authMiddleware, requirePermission('staff.manage'), validate(shiftSchema), async (req, res) => {
    try {
      const { staff_name, doctor_id, shift_date, start_time, end_time, grace_minutes } = req.body;
      const id = uuidv4();
      await q(
        `INSERT INTO staff_shifts (id, tenant_id, staff_name, doctor_id, shift_date, start_time, end_time, grace_minutes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [id, req.user.tenant_id, staff_name, doctor_id || null, shift_date, start_time, end_time, grace_minutes]
      );
      res.status(201).json({ success: true, shift: { id, staff_name, shift_date, start_time, end_time } });
    } catch (e) {
      if (e.code === '23505') {
        return res.status(409).json({ error: `${req.body.staff_name} uchun ${req.body.shift_date} kuni smena allaqachon mavjud` });
      }
      serverFail(res, e, 'Smena qo\'shib bo\'lmadi');
    }
  });

  router.delete('/shifts/:id', authMiddleware, requirePermission('staff.manage'), async (req, res) => {
    try {
      const row = await qGet(
        'DELETE FROM staff_shifts WHERE id = $1 AND tenant_id = $2 RETURNING id',
        [req.params.id, req.user.tenant_id]
      );
      if (!row) return res.status(404).json({ error: 'Smena topilmadi' });
      res.json({ success: true });
    } catch (e) {
      serverFail(res, e, 'Smenani o\'chirib bo\'lmadi');
    }
  });

  // ─── Zona qoidalari ────────────────────────────────────────────────
  router.get('/zone-rules', authMiddleware, requirePermission('staff.read'), async (req, res) => {
    try {
      const rules = await q(
        `SELECT id, zone_id, rule_type, allowed_start, allowed_end, severity, enabled, created_at
         FROM vision_zone_rules WHERE tenant_id = $1 ORDER BY created_at`,
        [req.user.tenant_id]
      );
      res.json({ success: true, rules });
    } catch (e) {
      serverFail(res, e, 'Zona qoidalarini o\'qib bo\'lmadi');
    }
  });

  router.post('/zone-rules', authMiddleware, requirePermission('staff.manage'), validate(zoneRuleSchema), async (req, res) => {
    try {
      const { zone_id, rule_type, allowed_start, allowed_end, severity } = req.body;
      if (rule_type === 'after_hours' && (!allowed_start || !allowed_end)) {
        return res.status(400).json({ error: "after_hours qoidasi uchun allowed_start va allowed_end kerak" });
      }
      const id = uuidv4();
      await q(
        `INSERT INTO vision_zone_rules (id, tenant_id, zone_id, rule_type, allowed_start, allowed_end, severity)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (tenant_id, zone_id, rule_type)
         DO UPDATE SET allowed_start = EXCLUDED.allowed_start,
                       allowed_end = EXCLUDED.allowed_end,
                       severity = EXCLUDED.severity,
                       enabled = true`,
        [id, req.user.tenant_id, zone_id, rule_type, allowed_start || null, allowed_end || null, severity]
      );
      res.status(201).json({ success: true, rule: { id, zone_id, rule_type, severity } });
    } catch (e) {
      serverFail(res, e, 'Zona qoidasini saqlab bo\'lmadi');
    }
  });

  router.put('/zone-rules/:id', authMiddleware, requirePermission('staff.manage'), async (req, res) => {
    try {
      const enabled = req.body?.enabled;
      if (typeof enabled !== 'boolean') {
        return res.status(400).json({ error: 'Faqat enabled: true|false qabul qilinadi' });
      }
      const row = await qGet(
        'UPDATE vision_zone_rules SET enabled = $1 WHERE id = $2 AND tenant_id = $3 RETURNING id, enabled',
        [enabled, req.params.id, req.user.tenant_id]
      );
      if (!row) return res.status(404).json({ error: 'Zona qoidasi topilmadi' });
      res.json({ success: true, rule: row });
    } catch (e) {
      serverFail(res, e, 'Zona qoidasini yangilab bo\'lmadi');
    }
  });

  return router;
}
