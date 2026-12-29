import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createHash, randomUUID } from 'node:crypto';
import { closeTestApp, getTestApp } from './helpers/test-app.js';
import { JWT_ISSUER } from '../backend/shared.js';
import { deletePhotos } from '../backend/services/staff-face-photos.js';

/** Haqiqiy bazada: xodim telefonda yuzini kiritadi → kirish kamerasi rasmini oladi → admin tozalaydi. */
let app, adminToken, staffToken, tenantId, staffId, unsafeQuery;
const tgId = Number(`8${String(Date.now()).slice(-9)}`);
const deviceToken = `kd_sinov_${randomUUID()}`;
const deviceId = randomUUID();
const jpeg = (fill) => 'data:image/jpeg;base64,'
  + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(2000, fill)]).toString('base64');
const descriptors = Array.from({ length: 5 }, () => Array(128).fill(0.05));
const enroll = (body) => request(app).post('/api/attendance/mini-app/enroll-face')
  .set('Authorization', `Bearer ${staffToken}`).send(body);
const camera = (path) => request(app).get(`/api/attendance/staff-faces${path}`).set('X-Kiosk-Token', deviceToken);

beforeAll(async () => {
  app = await getTestApp();
  ({ unsafeQuery } = await import('../backend/db.js'));
  const res = await request(app).post('/api/auth/login').send({ username: 'admin', password: process.env.SEED_ADMIN_PASSWORD });
  adminToken = res.body.token;
  tenantId = jwt.decode(adminToken).tenant_id;
  [{ id: staffId }] = await unsafeQuery.q(
    `INSERT INTO staff_members (tenant_id, telegram_id, full_name, role, is_active)
     VALUES ($1, $2, 'Sinov Yuz Xodimi', 'nurse', true) RETURNING id`, [tenantId, tgId]);
  await unsafeQuery.q(
    `INSERT INTO kiosk_devices (id, tenant_id, name, kind, token_hash, token_prefix)
     VALUES ($1, $2, 'Sinov yuz kamera', 'attendance', $3, 'kd_sinov')`,
    [deviceId, tenantId, createHash('sha256').update(deviceToken).digest('hex')]);
  staffToken = jwt.sign({ jti: randomUUID(), id: tgId, staff_id: staffId, tenant_id: tenantId, role: 'nurse' },
    process.env.JWT_SECRET, { algorithm: 'HS256', issuer: JWT_ISSUER, audience: 'falcon-attendance-mini-app' });
});

afterAll(async () => {
  if (unsafeQuery && staffId) {
    deletePhotos(tenantId, staffId);
    await unsafeQuery.q('DELETE FROM staff_members WHERE id = $1', [staffId]).catch(() => {});
    await unsafeQuery.q('DELETE FROM kiosk_devices WHERE id = $1', [deviceId]).catch(() => {});
  }
  await closeTestApp();
});

describe('Xodim yuzini mini appda kiritish', () => {
  it('roziliksiz qabul qilinmaydi', async () => {
    const res = await enroll({ face_images: [jpeg(1)], descriptors });
    expect(res.status).toBe(422);
    expect(res.body.code).toBe('CONSENT_REQUIRED');
    expect((await camera(`/${staffId}/photos`)).status).toBe(404);
  });

  it('rozilik bilan saqlanadi va kamera rasmlarni oladi', async () => {
    const res = await enroll({ face_images: [jpeg(1), jpeg(2), jpeg(3)], descriptors, consent: true });
    expect(res.status).toBe(200);
    const [row] = await unsafeQuery.q('SELECT face_consent_at FROM staff_members WHERE id = $1', [staffId]);
    expect(row.face_consent_at).toBeTruthy();

    const list = await camera('');
    const me = list.body.staff.find((s) => String(s.id) === String(staffId));
    expect(me).toMatchObject({ full_name: 'Sinov Yuz Xodimi', face_enrolled: true });
    expect(me.face_enrolled_at).toBeTruthy();
    expect(JSON.stringify(list.body)).not.toContain('descriptor');

    const photos = await camera(`/${staffId}/photos`);
    expect(photos.status).toBe(200);
    expect(photos.body.photos).toHaveLength(3);
  });

  it('rasmni qurilma tokenisiz (oddiy admin bilan ham) olib bo\'lmaydi', async () => {
    const res = await request(app).get(`/api/attendance/staff-faces/${staffId}/photos`).set('Authorization', `Bearer ${adminToken}`);
    expect([401, 403]).toContain(res.status);
  });

  it('admin tozalagach rasm va rozilik o\'chadi', async () => {
    const res = await request(app).delete(`/api/attendance/staff/${staffId}/face`).set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    expect((await camera(`/${staffId}/photos`)).status).toBe(404);
    const [row] = await unsafeQuery.q('SELECT photo_url, face_consent_at FROM staff_members WHERE id = $1', [staffId]);
    expect(row).toMatchObject({ photo_url: null, face_consent_at: null });
  });
});
