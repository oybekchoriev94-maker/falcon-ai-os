import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import knexFactory from 'knex';
import { randomUUID } from 'node:crypto';
import config from '../knexfile.js';
import { seedBrand } from '../migrations/067_oqtosh_brand.js';

/** 067 migratsiyasi: vaqtinchalik tenantda, tranzaksiya oxirida bekor qilinadi. */
let db;
let trx;
const tenantId = `t-067-${randomUUID()}`;

beforeAll(async () => {
  db = knexFactory(config.test);
  trx = await db.transaction();
  await trx('tenants').insert({ id: tenantId, name: 'Sinov 067' });
  // Klinika o'zi yuklagan logo saqlanib qolishi kerak
  await trx('clinic_settings').insert({ tenant_id: tenantId, key: 'logo_url', value: '/uploads/logos/own.png' });
  await seedBrand(trx, tenantId);
  await seedBrand(trx, tenantId);
});

afterAll(async () => {
  await trx?.rollback();
  await db?.destroy();
});

describe('067: klinika brendi', () => {
  it("mavjud logo o'zgarmaydi, ijtimoiy tarmoqlar qo'shiladi", async () => {
    const rows = await trx('clinic_settings').where({ tenant_id: tenantId }).orderBy('key');
    expect(rows.map((r) => [r.key, r.value])).toEqual([
      ['logo_url', '/uploads/logos/own.png'],
      ['socials', '@oqtosh_klinika, @surgeon_bexruz'],
    ]);
  });

  it("bo'sh manzil to'ldiriladi", async () => {
    const t = await trx('tenants').where({ id: tenantId }).first('address');
    expect(t.address).toContain('Termiz tumani');
  });
});
