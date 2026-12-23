import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import knexFactory from 'knex';
import { randomUUID } from 'node:crypto';
import config from '../knexfile.js';
import { seedTenant } from '../migrations/066_oqtosh_missing_doctors.js';

/** 066 migratsiyasi: vaqtinchalik tenantda, tranzaksiya oxirida bekor qilinadi. */
let db;
let trx;
const tenantId = `t-066-${randomUUID()}`;

beforeAll(async () => {
  db = knexFactory(config.test);
  trx = await db.transaction();
  await trx('tenants').insert({ id: tenantId, name: 'Sinov 066' });
  await trx('services_catalog').insert({
    id: randomUUID(), tenant_id: tenantId, name: 'Urolog qabuli', category: 'Qabul',
    specialty: 'urolog', price: 80000, active: true,
  });
  // Teskari tartib va boshqa registr — dublikat ochilmasligi kerak
  await trx('doctors').insert({
    id: randomUUID(), tenant_id: tenantId, first_name: 'MUSAYEVA', last_name: 'barno',
    specialization: 'uzi', status: 'Faol',
  });
  await seedTenant(trx, tenantId);
  await seedTenant(trx, tenantId);
});

afterAll(async () => {
  await trx?.rollback();
  await db?.destroy();
});

describe('066: yetishmayotgan shifokorlar', () => {
  it('ikki marta ishlaganda ham har biri bittadan', async () => {
    const rows = await trx('doctors').where({ tenant_id: tenantId }).orderBy('last_name');
    expect(rows).toHaveLength(3);
    expect(rows.filter((r) => r.specialization === 'terapevt')).toHaveLength(2);
    expect(rows.filter((r) => r.specialization === 'uzi')).toHaveLength(1);
  });

  it('yangi terapevtlarga 6 kunlik jadval ochiladi', async () => {
    const schedules = await trx('doctor_schedules').where({ tenant_id: tenantId });
    expect(schedules).toHaveLength(12);
  });

  it("qabul xizmatlari \"Shifokor qabuli\" deb belgilanadi", async () => {
    const rows = await trx('services_catalog').where({ tenant_id: tenantId }).orderBy('name');
    expect(rows.map((r) => [r.name, r.is_consultation, r.category])).toEqual([
      ['Terapevt qabuli', true, 'Shifokor qabuli'],
      ['Urolog qabuli', true, 'Shifokor qabuli'],
    ]);
  });
});
