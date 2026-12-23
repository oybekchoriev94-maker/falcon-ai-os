/**
 * Migratsiya 064: istoriya qoralamalari.
 *
 * Ovozdan tayyorlangan matn shifokor tasdiqlamaguncha shu yerda turadi — 003 bo'limlari jadvallariga
 * (daily_notes va h.k.) va chop etishga faqat tasdiqlangani tushadi. Kim va qachon tasdiqlagani saqlanadi.
 */
const POLICY = 'falcon_tenant_isolation';

export async function up(knex) {
  if (!(await knex.schema.hasTable('history_drafts'))) {
    await knex.schema.createTable('history_drafts', (t) => {
      t.uuid('id').primary();
      t.text('tenant_id').notNullable().references('id').inTable('tenants').onDelete('CASCADE');
      t.uuid('admission_id').notNullable().references('id').inTable('admissions').onDelete('CASCADE');
      t.uuid('patient_id');
      t.string('section', 40).notNullable();
      t.jsonb('data_json').notNullable();
      t.text('raw_text');
      t.string('status', 20).notNullable().defaultTo('draft'); // draft | confirmed | discarded
      t.uuid('created_by');
      t.text('created_by_name');
      t.timestamp('created_at').notNullable().defaultTo(knex.fn.now());
      t.uuid('confirmed_by');
      t.text('confirmed_by_name');
      t.timestamp('confirmed_at');
      t.uuid('record_id'); // tasdiqlanganda yaratilgan yozuv (masalan daily_notes.id)
      t.index(['tenant_id', 'admission_id', 'section', 'status']);
    });
  }
  await knex.raw('ALTER TABLE history_drafts ENABLE ROW LEVEL SECURITY');
  await knex.raw(`DROP POLICY IF EXISTS ${POLICY} ON history_drafts`);
  await knex.raw(`
    CREATE POLICY ${POLICY} ON history_drafts
    FOR ALL
    USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), ''))
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), ''))
  `);
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('history_drafts');
}
