import { Router } from 'express';
import { unsafeQuery } from '../db.js';

const { q, qGet } = unsafeQuery;

function requireSuperAdmin(req, res, next) {
  const role = req.user?.role || req.role;
  if (role !== 'superadmin') return res.status(403).json({ error: 'Faqat super-admin uchun' });
  next();
}

export default function adminRoutes() {
  const router = Router();

  router.get('/tenants', async (req, res) => {
    try {
      const tenants = await q(`
        SELECT t.id, t.code, t.name, t.short_name, t.type, t.region, t.city,
          t.status, t.plan, t.trial_ends_at, t.created_at, t.email,
          t.verified,
          (SELECT COUNT(*) FROM users WHERE tenant_id = t.id) as users_count,
          (SELECT COUNT(*) FROM patients WHERE tenant_id = t.id) as patients_count,
          (SELECT COALESCE(SUM(amount), 0) FROM payment_transactions WHERE tenant_id = t.id AND status = 'paid') as total_revenue
        FROM tenants t
        ORDER BY t.created_at DESC
      `);
      res.json({ success: true, tenants, total: tenants.length });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  router.get('/tenants/:id', async (req, res) => {
    try {
      const tenant = await qGet(`
        SELECT t.*,
          (SELECT json_agg(json_build_object('id', u.id, 'username', u.username, 'role', u.role, 'name', u.name, 'created_at', u.created_at)) FROM users u WHERE u.tenant_id = t.id) as users,
          (SELECT json_agg(json_build_object('key', cs.key, 'value', cs.value)) FROM clinic_settings cs WHERE cs.tenant_id = t.id) as settings
        FROM tenants t WHERE t.id = $1
      `, [req.params.id]);
      if (!tenant) return res.status(404).json({ error: 'Tenant topilmadi' });
      const sub = await qGet("SELECT * FROM subscriptions WHERE tenant_id = $1", [req.params.id]);
      res.json({ success: true, tenant, subscription: sub });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  router.patch('/tenants/:id', async (req, res) => {
    try {
      const allowed = ['plan', 'status', 'verified', 'short_name'];
      const updates = [];
      const values = [];
      let idx = 1;
      for (const [key, value] of Object.entries(req.body)) {
        if (allowed.includes(key)) {
          updates.push(`${key} = $${idx++}`);
          values.push(value);
        }
      }
      if (updates.length === 0) return res.status(400).json({ error: 'O\'zgartirish uchun maydon yo\'q' });
      values.push(req.params.id);
      await q(`UPDATE tenants SET ${updates.join(', ')} WHERE id = $${idx}`, values);
      res.json({ success: true, message: 'Tenant yangilandi' });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  router.get('/usage', async (req, res) => {
    try {
      const { getTenantUsage } = await import('../tenant-rate-limit.js');
      const tenants = await q("SELECT id, code, name, plan, status FROM tenants ORDER BY created_at DESC");
      const usage = tenants.map(t => ({ ...t, ...getTenantUsage(t.id) }));
      res.json({ success: true, usage });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  router.get('/users', async (req, res) => {
    try {
      const users = await q(`
        SELECT u.id, u.username, u.role, u.created_at, t.name as tenant_name
        FROM users u
        JOIN tenants t ON t.id = u.tenant_id
        ORDER BY u.created_at DESC LIMIT 200
      `);
      res.json({ success: true, users: users.map(u => ({ ...u, last_login: null })) });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  router.post('/tenants/:id/status', async (req, res) => {
    try {
      const tenant = await qGet("SELECT status FROM tenants WHERE id = $1", [req.params.id]);
      if (!tenant) return res.status(404).json({ error: 'Tenant topilmadi' });
      const next = tenant.status === 'suspended' ? 'active' : 'suspended';
      await q("UPDATE tenants SET status = $1 WHERE id = $2", [next, req.params.id]);
      res.json({ success: true, status: next });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  router.get('/subscriptions', async (req, res) => {
    try {
      const subs = await q(`
        SELECT s.*, t.name as tenant_name, t.code as tenant_code, t.email,
          sp.name as plan_name, sp.code as plan_code, sp.monthly_price
        FROM subscriptions s
        JOIN tenants t ON t.id = s.tenant_id
        JOIN subscription_plans sp ON sp.id = s.plan_id
        ORDER BY s.created_at DESC
      `);
      res.json({ success: true, subscriptions: subs, total: subs.length });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  router.get('/transactions', async (req, res) => {
    try {
      const txns = await q(`
        SELECT pt.*, t.name as tenant_name, t.code as tenant_code
        FROM payment_transactions pt
        JOIN tenants t ON t.id = pt.tenant_id
        WHERE pt.type = 'subscription'
        ORDER BY pt.created_at DESC LIMIT 50
      `);
      res.json({ success: true, transactions: txns });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  router.get('/stats', async (req, res) => {
    try {
      const [totalTenants, activeTenants, totalRevenue, totalPatients, totalUsers, planDist] = await Promise.all([
        qGet("SELECT COUNT(*) as c FROM tenants"),
        qGet("SELECT COUNT(*) as c FROM tenants WHERE status = 'active'"),
        qGet("SELECT COALESCE(SUM(amount), 0) as s FROM payment_transactions WHERE status = 'paid' AND type = 'subscription'"),
        qGet("SELECT COUNT(*) as c FROM patients"),
        qGet("SELECT COUNT(*) as c FROM users"),
        q("SELECT plan, COUNT(*) as count FROM tenants GROUP BY plan"),
      ]);
      res.json({
        success: true,
        stats: {
          total_tenants: Number(totalTenants.c),
          active_tenants: Number(activeTenants.c),
          total_revenue: Number(totalRevenue.s),
          total_patients: Number(totalPatients.c),
          active_users: Number(totalUsers.c),
          plan_distribution: planDist.reduce((acc, r) => ({ ...acc, [r.plan]: Number(r.count) }), {}),
        }
      });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  router.get('/backups', async (req, res) => {
    try {
      const { listBackups } = await import('../services/backup.js');
      const result = listBackups();
      res.json(result);
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  router.post('/backup', async (req, res) => {
    try {
      const { createBackup } = await import('../services/backup.js');
      const result = await createBackup();
      res.json(result);
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  router.post('/backup/restore', async (req, res) => {
    try {
      const { restoreBackup } = await import('../services/backup.js');
      const result = await restoreBackup(req.body.filename);
      res.json(result);
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  router.patch('/users/:id/reset-password', async (req, res) => {
    try {
      const { newPassword } = req.body;
      if (!newPassword || newPassword.length < 4) {
        return res.status(400).json({ error: 'Yangi parol kamida 4 belgi bo\'lishi kerak' });
      }
      const bcrypt = await import('bcrypt');
      const hashed = bcrypt.hashSync(newPassword, 10);
      await q("UPDATE users SET password = $1 WHERE id = $2", [hashed, req.params.id]);
      res.json({ success: true, message: 'Parol tiklandi' });
    } catch (e) { res.status(500).json({ error: e.message }); }
  });

  // ==========================================
  // AZIZA AI KNOWLEDGE BASE (CRUD)
  // ==========================================
  router.get('/aziza-kb', async (req, res) => {
    try {
      const { category, is_active, q: searchQ, clinic_id, limit = 50, offset = 0 } = req.query;
      let conditions = [];
      let params = [];
      let idx = 1;

      if (category) {
        conditions.push(`category = $${idx++}`);
        params.push(category);
      }
      if (is_active !== undefined) {
        conditions.push(`is_active = $${idx++}`);
        params.push(is_active === 'true' || is_active === true);
      }
      if (clinic_id) {
        conditions.push(`(clinic_id = $${idx} OR clinic_id IS NULL)`);
        params.push(clinic_id);
        idx++;
      }
      if (searchQ) {
        conditions.push(`(title ILIKE $${idx} OR content ILIKE $${idx} OR $${idx+1}::text = ANY(keywords))`);
        params.push(`%${searchQ}%`);
        params.push(searchQ);
        idx += 2;
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const queryParams = [...params, Number(limit), Number(offset)];

      const items = await q(`
        SELECT id, clinic_id, category, title, keywords, content, triage_hint, is_active, created_at, updated_at
        FROM aziza_knowledge_base
        ${whereClause}
        ORDER BY created_at DESC
        LIMIT $${idx++} OFFSET $${idx++}
      `, queryParams);

      const countRes = await qGet(`
        SELECT COUNT(*) as total FROM aziza_knowledge_base ${whereClause}
      `, params);

      res.json({ success: true, items, total: Number(countRes?.total || 0) });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  router.post('/aziza-kb', async (req, res) => {
    try {
      const { category, title, keywords, content, triage_hint, clinic_id = 'oqtosh', is_active = true } = req.body || {};
      if (!category || !title || !content) {
        return res.status(400).json({ success: false, error: 'category, title va content maydonlari majburiy' });
      }

      const kwArray = Array.isArray(keywords)
        ? keywords
        : (typeof keywords === 'string' ? keywords.split(',').map(s => s.trim()).filter(Boolean) : []);

      const validTriage = ['green', 'yellow', 'red'].includes(triage_hint) ? triage_hint : null;

      const newItem = await qGet(`
        INSERT INTO aziza_knowledge_base (clinic_id, category, title, keywords, content, triage_hint, is_active)
        VALUES ($1, $2, $3, $4::TEXT[], $5, $6, $7)
        RETURNING id, clinic_id, category, title, keywords, content, triage_hint, is_active, created_at, updated_at
      `, [clinic_id || 'oqtosh', category, title, kwArray, content, validTriage, is_active ?? true]);

      res.status(201).json({ success: true, item: newItem });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  router.put('/aziza-kb/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const { category, title, keywords, content, triage_hint, is_active, clinic_id } = req.body || {};

      const existing = await qGet('SELECT * FROM aziza_knowledge_base WHERE id = $1', [id]);
      if (!existing) {
        return res.status(404).json({ success: false, error: 'Bilim bazasi yozuvi topilmadi' });
      }

      const kwArray = keywords !== undefined
        ? (Array.isArray(keywords) ? keywords : String(keywords).split(',').map(s => s.trim()).filter(Boolean))
        : existing.keywords;

      const validTriage = triage_hint !== undefined
        ? (['green', 'yellow', 'red'].includes(triage_hint) ? triage_hint : null)
        : existing.triage_hint;

      const updated = await qGet(`
        UPDATE aziza_knowledge_base
        SET
          category = COALESCE($1, category),
          title = COALESCE($2, title),
          keywords = $3::TEXT[],
          content = COALESCE($4, content),
          triage_hint = $5,
          is_active = COALESCE($6, is_active),
          clinic_id = COALESCE($7, clinic_id),
          updated_at = NOW()
        WHERE id = $8
        RETURNING id, clinic_id, category, title, keywords, content, triage_hint, is_active, created_at, updated_at
      `, [category || null, title || null, kwArray, content || null, validTriage, is_active !== undefined ? is_active : null, clinic_id || null, id]);

      res.json({ success: true, item: updated });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  router.delete('/aziza-kb/:id', async (req, res) => {
    try {
      const { id } = req.params;
      const existing = await qGet('SELECT id FROM aziza_knowledge_base WHERE id = $1', [id]);
      if (!existing) {
        return res.status(404).json({ success: false, error: 'Bilim bazasi yozuvi topilmadi' });
      }

      await q('DELETE FROM aziza_knowledge_base WHERE id = $1', [id]);
      res.json({ success: true, message: 'Yozuv muvaffaqiyatli o\'chirildi', id });
    } catch (e) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  return router;

  return router;
}