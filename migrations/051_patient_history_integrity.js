/** Link medical reports to canonical patient records without guessing ambiguous names. */
export async function up(knex) {
  if (!(await knex.schema.hasTable('medical_reports'))) return;
  if (!(await knex.schema.hasColumn('medical_reports', 'patient_id'))) {
    await knex.schema.alterTable('medical_reports', (t) => {
      t.uuid('patient_id').nullable().references('id').inTable('patients').onDelete('SET NULL');
    });
  }
  await knex.raw(`
    UPDATE medical_reports r SET patient_id = p.id FROM patients p
    WHERE r.patient_id IS NULL AND r.tenant_id = p.tenant_id
      AND lower(trim(r.patient_name)) = lower(trim(concat_ws(' ', p.first_name, p.last_name)))
      AND 1 = (SELECT count(*) FROM patients p2 WHERE p2.tenant_id = r.tenant_id
        AND lower(trim(r.patient_name)) = lower(trim(concat_ws(' ', p2.first_name, p2.last_name))))
  `);
  await knex.raw('CREATE INDEX IF NOT EXISTS medical_reports_tenant_patient_idx ON medical_reports (tenant_id, patient_id, created_at DESC)');
}
export async function down(knex) {
  await knex.raw('DROP INDEX IF EXISTS medical_reports_tenant_patient_idx');
  if (await knex.schema.hasColumn('medical_reports', 'patient_id')) await knex.schema.alterTable('medical_reports', (t) => t.dropColumn('patient_id'));
}
