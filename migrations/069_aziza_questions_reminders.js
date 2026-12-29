/**
 * Migratsiya 069: Aziza — javobsiz savollar, homiladorlik eslatmalari, javobni kim tasdiqlagani.
 *
 * Savollar ANONIM: bemor ismi, telefoni yoki Telegram ID saqlanmaydi.
 * Eslatma faqat ayol o'zi yoqsa yuboriladi (aziza_reminders, sukut bo'yicha o'chiq).
 */
const POLICY = 'falcon_tenant_isolation';
const TABLES = ['aziza_questions', 'aziza_reminder_log'];

export async function up(knex) {
  if (!(await knex.schema.hasTable('aziza_questions'))) {
    await knex.schema.createTable('aziza_questions', (t) => {
      t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
      t.text('tenant_id').notNullable().references('id').inTable('tenants').onDelete('CASCADE');
      t.text('norm').notNullable(); // bir xil savolni yig'ish uchun
      t.text('question').notNullable();
      t.integer('times').notNullable().defaultTo(1);
      t.string('status', 20).notNullable().defaultTo('open'); // open | answered | dismissed
      t.uuid('kb_id');
      t.timestamp('first_at').notNullable().defaultTo(knex.fn.now());
      t.timestamp('last_at').notNullable().defaultTo(knex.fn.now());
      t.unique(['tenant_id', 'norm']);
    });
  }
  if (!(await knex.schema.hasTable('aziza_reminder_log'))) {
    await knex.schema.createTable('aziza_reminder_log', (t) => {
      t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
      t.text('tenant_id').notNullable().references('id').inTable('tenants').onDelete('CASCADE');
      t.string('telegram_id', 100).notNullable();
      t.string('kind', 30).notNullable();
      t.timestamp('sent_at').notNullable().defaultTo(knex.fn.now());
      t.index(['tenant_id', 'telegram_id', 'sent_at']);
    });
  }
  for (const table of TABLES) {
    await knex.raw(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
    await knex.raw(`DROP POLICY IF EXISTS ${POLICY} ON ${table}`);
    await knex.raw(`
      CREATE POLICY ${POLICY} ON ${table}
      FOR ALL
      USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), ''))
      WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), ''))
    `);
  }
  await knex.raw(`
    ALTER TABLE telegram_users ADD COLUMN IF NOT EXISTS aziza_reminders BOOLEAN NOT NULL DEFAULT false;
    ALTER TABLE aziza_knowledge_base
      ADD COLUMN IF NOT EXISTS approved_by_name TEXT,
      ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
  `);
}

export async function down(knex) {
  for (const table of TABLES) await knex.schema.dropTableIfExists(table);
  await knex.raw(`
    ALTER TABLE telegram_users DROP COLUMN IF EXISTS aziza_reminders;
    ALTER TABLE aziza_knowledge_base DROP COLUMN IF EXISTS approved_by_name, DROP COLUMN IF EXISTS approved_at;
  `);
}
