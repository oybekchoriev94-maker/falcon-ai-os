/**
 * Jarrohlik operatsiyalari katalogi CRUD.
 * Multi-tenant: tenant_id JWT token dan olinadi.
 */
import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';

const surgerySchema = z.object({
  name: z.string().trim().min(1).max(255),
  category: z.string().trim().max(100).optional().nullable(),
  price: z.coerce.number().min(0).max(1_000_000_000),
  foreign_price: z.coerce.number().min(0).max(1_000_000_000).optional().nullable(),
  active: z.coerce.boolean().optional(),
});

export default function surgeriesRoutes(pool, authMiddleware, checkRole, serverError) {
  const router = Router();

  async function q(sql, params = []) {
    const r = await pool.query(sql, params);
    return /^SELECT/i.test(sql.trim()) ? r.rows : r;
  }
  async function qGet(sql, params = []) {
    const r = await pool.query(sql, params);
    return r.rows[0] || null;
  }
  const tid = (req) => req.user?.tenant_id || req.tenant_id;

  // GET / — Barcha jarrohlik operatsiyalari
  router.get('/', authMiddleware, async (req, res) => {
    try {
      const tenantId = tid(req);
      const activeOnly = String(req.query.active_only || '') === 'true';
      let where = 'tenant_id = $1';
      if (activeOnly) where += ' AND active = TRUE';
      const rows = await q(
        `SELECT id, name, category, price::float8 AS price,
                COALESCE(foreign_price, price)::float8 AS foreign_price,
                active, created_at
         FROM surgeries WHERE ${where} ORDER BY name`,
        [tenantId]
      );
      res.json({ success: true, total: rows.length, surgeries: rows });
    } catch (e) {
      if (serverError) return serverError(res, e);
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // POST / — Yangi operatsiya qo'shish
  router.post('/', authMiddleware, checkRole('admin', 'ceo', 'superadmin'), async (req, res) => {
    try {
      const parsed = surgerySchema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: "Noto'g'ri ma'lumot", details: parsed.error.flatten() });
      }
      const d = parsed.data;
      const id = uuidv4();
      const row = await qGet(
        `INSERT INTO surgeries (id, tenant_id, name, category, price, foreign_price, active)
         VALUES ($1,$2,$3,$4,$5,$6,COALESCE($7, TRUE))
         RETURNING id, name, category, price::float8 AS price,
                   COALESCE(foreign_price, price)::float8 AS foreign_price,
                   active, created_at`,
        [id, tid(req), d.name, d.category || 'Jarrohlik', d.price, d.foreign_price || d.price, d.active]
      );
      res.status(201).json({ success: true, surgery: row });
    } catch (e) {
      if (serverError) return serverError(res, e);
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // PUT /:id — Yangilash
  router.put('/:id', authMiddleware, checkRole('admin', 'ceo', 'superadmin'), async (req, res) => {
    try {
      const parsed = surgerySchema.partial().safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ success: false, error: "Noto'g'ri ma'lumot", details: parsed.error.flatten() });
      }
      const d = parsed.data;
      const sets = [];
      const params = [];
      for (const [col, val] of Object.entries(d)) {
        if (val === undefined) continue;
        params.push(val);
        sets.push(`${col} = $${params.length}`);
      }
      if (!sets.length) return res.status(400).json({ success: false, error: "O'zgartirish maydoni berilmagan" });
      params.push(tid(req), req.params.id);
      const row = await qGet(
        `UPDATE surgeries SET ${sets.join(', ')}
         WHERE tenant_id = $${params.length - 1} AND id = $${params.length}
         RETURNING id, name, category, price::float8 AS price,
                   COALESCE(foreign_price, price)::float8 AS foreign_price,
                   active, created_at`,
        params
      );
      if (!row) return res.status(404).json({ success: false, error: 'Operatsiya topilmadi' });
      res.json({ success: true, surgery: row });
    } catch (e) {
      if (serverError) return serverError(res, e);
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // DELETE /:id — Deaktivatsiya
  router.delete('/:id', authMiddleware, checkRole('admin', 'ceo', 'superadmin'), async (req, res) => {
    try {
      const row = await qGet(
        `UPDATE surgeries SET active = FALSE WHERE tenant_id = $1 AND id = $2 RETURNING id`,
        [tid(req), req.params.id]
      );
      if (!row) return res.status(404).json({ success: false, error: 'Operatsiya topilmadi' });
      res.json({ success: true, deactivated: row.id });
    } catch (e) {
      if (serverError) return serverError(res, e);
      res.status(500).json({ success: false, error: e.message });
    }
  });

  return router;
}
