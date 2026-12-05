/**
 * Migratsiya 056: tenant_id ustuni bor, lekin RLS siyosati yo'q jadvallarni yopish.
 *
 * 054 migratsiyasi `surgeries` va `operation_protocols` jadvallarini RLS'siz
 * yaratgan edi — ya'ni bir klinika ilovasi boshqa klinika jarrohlik
 * yozuvlarini ko'rishi mumkin edi. Bu migratsiya public sxemadagi tenant_id
 * ustuni bor HAR BIR jadvalda RLS'ni yoqadi va `falcon_tenant_isolation`
 * siyosatini (008/036 bilan bir xil) qo'llaydi. Idempotent.
 */

const POLICY_NAME = 'falcon_tenant_isolation';

function quoteIdentifier(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

export async function up(knex) {
  const result = await knex.raw(`
    SELECT c.relname AS table_name
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.oid
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
      AND a.attname = 'tenant_id'
      AND NOT a.attisdropped
      AND (
        NOT c.relrowsecurity
        OR NOT EXISTS (
          SELECT 1 FROM pg_policy p
          WHERE p.polrelid = c.oid AND p.polname = ?
        )
      )
  `, [POLICY_NAME]);

  for (const { table_name: table } of result.rows) {
    const qualified = `public.${quoteIdentifier(table)}`;
    const policy = quoteIdentifier(POLICY_NAME);
    await knex.raw(`ALTER TABLE ${qualified} ENABLE ROW LEVEL SECURITY`);
    await knex.raw(`DROP POLICY IF EXISTS ${policy} ON ${qualified}`);
    await knex.raw(`
      CREATE POLICY ${policy} ON ${qualified}
      FOR ALL
      USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), ''))
      WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), ''))
    `);
  }
}

export async function down() {
  // Xavfsizlik siyosati — orqaga qaytarishda RLS o'chirilmaydi.
}
