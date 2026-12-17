/**
 * Migratsiya 060: ombor sarfini bo'lim / shifokor / bemor / qabulga bog'lash.
 *
 * Avval CONSUMPTION yozuvi faqat "kim, qaysi mahsulot, qancha" ni saqlardi —
 * dori va sarf materiallari xarajatini bo'lim, shifokor yoki bemor bo'yicha
 * taqsimlab bo'lmasdi. Endi sarf paytida kontekst va o'sha paytdagi birlik
 * narxi (unit_cost) yoziladi — keyin narx o'zgarsa ham eski xarajat buzilmaydi.
 * Barcha ustunlar ixtiyoriy: eski chaqiruvlar o'zgarishsiz ishlayveradi.
 */
const COLUMNS = [
  ['department', 'varchar(100)'],
  ['doctor_ref', 'text'],
  ['patient_ref', 'text'],
  ['appointment_ref', 'text'],
  ['unit_cost', 'double precision'],
];

export async function up(knex) {
  for (const [name, type] of COLUMNS) {
    if (!(await knex.schema.hasColumn('inventory_transactions', name))) {
      await knex.raw(`ALTER TABLE inventory_transactions ADD COLUMN ${name} ${type}`);
    }
  }
  await knex.raw(
    `CREATE INDEX IF NOT EXISTS inventory_tx_alloc_idx
       ON inventory_transactions (tenant_id, type, created_at, department)`
  );
}

export async function down(knex) {
  await knex.raw('DROP INDEX IF EXISTS inventory_tx_alloc_idx');
  for (const [name] of COLUMNS) {
    await knex.raw(`ALTER TABLE inventory_transactions DROP COLUMN IF EXISTS ${name}`);
  }
}
