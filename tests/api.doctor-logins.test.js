import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { closeTestApp, getTestApp } from './helpers/test-app.js';

/**
 * Klinika sozlamalari → Shifokor loginlari:
 * admin login beradi → shifokor vaqtinchalik parol bilan kiradi →
 * parolni almashtirmaguncha API yopiq → almashtirgach ishlaydi.
 */
let app;
let adminToken;
let tenantId;
let unsafeQuery;
const doctorId = randomUUID();
const lastName = `Loginov${Date.now()}`;

beforeAll(async () => {
  app = await getTestApp();
  ({ unsafeQuery } = await import('../backend/db.js'));
  const res = await request(app)
    .post('/api/auth/login')
    .send({ username: 'admin', password: process.env.SEED_ADMIN_PASSWORD });
  adminToken = res.body.token;
  tenantId = jwt.decode(adminToken).tenant_id;
  await unsafeQuery.q(
    `INSERT INTO doctors (id, tenant_id, first_name, last_name, specialization, status)
     VALUES ($1, $2, 'Test', $3, 'terapevt', 'Faol')`,
    [doctorId, tenantId, lastName]
  );
});

afterAll(async () => {
  if (unsafeQuery) await unsafeQuery.q('DELETE FROM doctors WHERE id = $1', [doctorId]).catch(() => {});
  await closeTestApp();
});

describe('Shifokor loginlari (klinika sozlamalari)', () => {
  let issued;
  let tempToken;

  it('requires login', async () => {
    const res = await request(app).get('/api/v1/tenants/doctor-logins');
    expect(res.status).toBe(401);
  });

  it('lists the clinic doctors for admin', async () => {
    const res = await request(app)
      .get('/api/v1/tenants/doctor-logins')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    const doc = res.body.doctors.find((d) => d.id === doctorId);
    expect(doc).toBeDefined();
    expect(doc.has_password).toBe(false);
  });

  it('rejects an invalid login name', async () => {
    const res = await request(app)
      .post(`/api/v1/tenants/doctor-logins/${doctorId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ username: 'Bad Name!' });
    expect(res.status).toBe(400);
  });

  it('rejects a login already used by a staff account', async () => {
    const res = await request(app)
      .post(`/api/v1/tenants/doctor-logins/${doctorId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ username: 'admin' });
    expect(res.status).toBe(409);
  });

  it('issues a login and a one-time password', async () => {
    const res = await request(app)
      .post(`/api/v1/tenants/doctor-logins/${doctorId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(res.status).toBe(200);
    expect(res.body.username).toBe(lastName.toLowerCase());
    expect(res.body.password).toMatch(/^[A-Z][a-z]{5}[2-9]{3}$/);
    issued = res.body;
  });

  it('logs in with the temporary password and flags the change', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ username: issued.username, password: issued.password });
    expect(res.status).toBe(200);
    expect(res.body.must_change_password).toBe(true);
    tempToken = res.body.token;
  });

  it('blocks the API until the password is changed', async () => {
    const res = await request(app)
      .get('/api/v1/tenants/me')
      .set('Authorization', `Bearer ${tempToken}`);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('PASSWORD_CHANGE_REQUIRED');
  });

  it('rejects reusing the temporary password', async () => {
    const res = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${tempToken}`)
      .send({ current_password: issued.password, new_password: issued.password });
    expect(res.status).toBe(400);
  });

  it('changes the password and unblocks the account', async () => {
    const newPassword = `Yangi-${Date.now()}`;
    const res = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${tempToken}`)
      .send({ current_password: issued.password, new_password: newPassword });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeDefined();
    expect(jwt.decode(res.body.token).pwd_change).toBeUndefined();

    const again = await request(app)
      .post('/api/auth/login')
      .send({ username: issued.username, password: newPassword });
    expect(again.status).toBe(200);
    expect(again.body.must_change_password).toBe(false);

    // Shifokor boshqa shifokorlarga login bera olmaydi
    const forbidden = await request(app)
      .get('/api/v1/tenants/doctor-logins')
      .set('Authorization', `Bearer ${again.body.token}`);
    expect(forbidden.status).toBe(403);
  });

  it('revokes access', async () => {
    const res = await request(app)
      .delete(`/api/v1/tenants/doctor-logins/${doctorId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
    const login = await request(app)
      .post('/api/auth/login')
      .send({ username: issued.username, password: 'anything' });
    expect(login.status).toBe(401);
  });
});
