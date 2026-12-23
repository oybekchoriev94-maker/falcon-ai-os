import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import knexFactory from 'knex';
import { randomUUID } from 'node:crypto';
import config from '../knexfile.js';
import { seedTenant } from '../migrations/068_oqtosh_rentgen_lab.js';

/** 068 migratsiyasi: vaqtinchalik tenantda, tranzaksiya oxirida bekor qilinadi. */
let db;
let trx;
const tenantId = `t-068-${randomUUID()}`;

beforeAll(async () => {
  db = knexFactory(config.test);
  trx = await db.transaction();
  await trx('tenants').insert({ id: tenantId, name: 'Sinov 068' });
  await trx('doctors').insert({
    id: randomUUID(), tenant_id: tenantId, first_name: 'M.', last_name: 'Mengliqulov',
    specialization: 'terapevt', status: 'Faol',
  });
  await seedTenant(trx, tenantId);
  await seedTenant(trx, tenantId);
});

afterAll(async () => {
  await trx?.rollback();
  await db?.destroy();
});

describe('068: rentgen va laboratoriya', () => {
  it('ikki marta ishlaganda ham dublikat yo\'q, terapevt ismi to\'ladi', async () => {
    const rows = await trx('doctors').where({ tenant_id: tenantId });
    expect(rows.map((r) => `${r.first_name} ${r.last_name} ${r.specialization}`).sort()).toEqual([
      'Mansur Mengliqulov laborant',
      'Mansur Mengliqulov terapevt',
      'Ortiq Qurbonov rentgen',
      'Salomat Mingniyazova laborant',
    ]);
    expect(await trx('doctor_schedules').where({ tenant_id: tenantId })).toHaveLength(18);
  });
});
