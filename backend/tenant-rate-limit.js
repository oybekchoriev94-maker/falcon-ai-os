import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { qGet, unsafeQuery } from './db.js';

const tenantCounters = new Map();
const deviceTenantCache = new Map(); // tokenHash -> { tenant_id, expiresAt }
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

const safeQGet = (sql, params) => (unsafeQuery?.qGet ? unsafeQuery.qGet(sql, params) : qGet(sql, params));

export function extractTenantId(req) {
  if (req.tenant_id) return req.tenant_id;
  if (req.deviceTenantId) return req.deviceTenantId;
  if (req.kioskTenantId) return req.kioskTenantId;
  if (req.user?.tenant_id) return req.user.tenant_id;
  if (req.headers?.authorization?.startsWith('Bearer ')) {
    try {
      const decoded = jwt.decode(req.headers.authorization.split(' ')[1]);
      if (decoded?.tenant_id) return decoded.tenant_id;
    } catch (_) {}
  }
  const deviceToken = req.headers?.['x-kiosk-token'] || req.headers?.['x-device-token'];
  if (deviceToken) {
    const hash = sha256(deviceToken);
    const cached = deviceTenantCache.get(hash);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.tenant_id;
    }
  }
  return 'default';
}

export async function resolveTenantId(req) {
  if (req.tenant_id) return req.tenant_id;
  if (req.deviceTenantId) return req.deviceTenantId;
  if (req.kioskTenantId) return req.kioskTenantId;
  if (req.user?.tenant_id) return req.user.tenant_id;
  if (req.headers?.authorization?.startsWith('Bearer ')) {
    try {
      const decoded = jwt.decode(req.headers.authorization.split(' ')[1]);
      if (decoded?.tenant_id) {
        req.tenant_id = decoded.tenant_id;
        return decoded.tenant_id;
      }
    } catch (_) {}
  }
  const deviceToken = req.headers?.['x-kiosk-token'] || req.headers?.['x-device-token'];
  if (deviceToken) {
    const hash = sha256(deviceToken);
    const cached = deviceTenantCache.get(hash);
    if (cached && Date.now() < cached.expiresAt) {
      req.tenant_id = cached.tenant_id;
      return cached.tenant_id;
    }
    try {
      const row = await safeQGet(
        `SELECT tenant_id FROM kiosk_devices WHERE token_hash = $1 AND is_active = true LIMIT 1`,
        [hash]
      );
      if (row?.tenant_id) {
        deviceTenantCache.set(hash, { tenant_id: row.tenant_id, expiresAt: Date.now() + 300000 }); // 5 min
        req.tenant_id = row.tenant_id;
        return row.tenant_id;
      }
    } catch (_) {}
  }
  return 'default';
}

const PLAN_LIMITS = {
  free:       { rpm: 30,  rpd: 500,   ai_rpd: 10 },
  basic:      { rpm: 60,  rpd: 2000,  ai_rpd: 100 },
  pro:        { rpm: 120, rpd: 10000, ai_rpd: 500 },
  enterprise: { rpm: 600, rpd: 100000, ai_rpd: 999999 },
};

function getLimits(planCode) {
  return PLAN_LIMITS[planCode] || PLAN_LIMITS.free;
}

// Tarifni req.subscription'dan olamiz. Agar u o'rnatilmagan bo'lsa (masalan
// tenantRateLimit checkSubscription'dan oldin ishlasa — middleware tartibi),
// tarifni o'zimiz aniqlaymiz va 60s kesh qilamiz. Aks holda Enterprise tenant
// ham xato "free" (10/kun) deb bloklanardi.
const planCache = new Map(); // tenantId -> { plan, expiresAt }
async function resolvePlanCode(req, tenantId) {
  if (req.subscription?.plan_code) return req.subscription.plan_code;
  const tid = tenantId || (await resolveTenantId(req));
  const cached = planCache.get(tid);
  if (cached && Date.now() < cached.expiresAt) return cached.plan;
  let plan = 'free';
  try {
    const row = await safeQGet(
      `SELECT sp.code AS plan_code FROM subscriptions s
       JOIN subscription_plans sp ON sp.id = s.plan_id
       WHERE s.tenant_id = $1 AND s.status = 'active' LIMIT 1`,
      [tid]
    );
    if (row?.plan_code) plan = row.plan_code;
  } catch { /* DB xatosida free — konservativ */ }
  planCache.set(tid, { plan, expiresAt: Date.now() + 60000 });
  return plan;
}

function cleanupExpired() {
  const now = Date.now();
  for (const [key, entry] of tenantCounters) {
    if (now > entry.expiresAt) tenantCounters.delete(key);
  }
}
setInterval(cleanupExpired, 60000);

export function tenantRateLimit(type = 'api') {
  return async (req, res, next) => {
    if (process.env.NODE_ENV === 'test') return next();

    const tenantId = await resolveTenantId(req);
    const planCode = await resolvePlanCode(req, tenantId);
    const limits = getLimits(planCode);

    const limit = type === 'ai' ? limits.ai_rpd : limits.rpm;
    const windowMs = type === 'ai' ? 86400000 : 60000;

    const key = `${tenantId}:${type}:${Math.floor(Date.now() / windowMs)}`;
    const now = Date.now();

    let entry = tenantCounters.get(key);
    if (!entry || now > entry.expiresAt) {
      entry = { count: 0, expiresAt: now + windowMs };
      tenantCounters.set(key, entry);
    }

    entry.count++;
    res.setHeader('X-RateLimit-Limit', limit);
    res.setHeader('X-RateLimit-Remaining', Math.max(0, limit - entry.count));
    res.setHeader('X-RateLimit-Plan', planCode);
    res.setHeader('X-Tenant-Id', tenantId);

    if (entry.count > limit) {
      const planNames = { free: 'Bepul', basic: 'Basic', pro: 'Professional', enterprise: 'Enterprise' };
      const retryAfter = Math.ceil((entry.expiresAt - now) / 1000);
      res.setHeader('Retry-After', retryAfter);
      return res.status(429).json({
        error: `So'rovlar limiti tugadi. Sizning tarifingiz: ${planNames[planCode] || planCode}. Limit: ${limit} ta / ${type === 'ai' ? 'kun' : 'daqiqa'}. Tarifni yangilang.`,
        limit, plan: planCode, retry_after: retryAfter, type,
      });
    }

    next();
  };
}

export function getTenantUsage(tenantId) {
  const now = Date.now();
  const minuteKey = `${tenantId}:api:${Math.floor(now / 60000)}`;
  const dayKey = `${tenantId}:ai:${Math.floor(now / 86400000)}`;
  return {
    rpm: tenantCounters.get(minuteKey)?.count || 0,
    ai_rpd: tenantCounters.get(dayKey)?.count || 0,
  };
}
