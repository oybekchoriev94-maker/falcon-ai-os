/**
 * Migratsiya 072: call-markaz — klinikaga kelgan qo'ng'iroqlar.
 *
 * Suhbat ovozi SAQLANMAYDI: faqat kim, qachon qo'ng'iroq qilgani va javob
 * berilgani. outcome bo'sh bo'lsa qo'ng'iroq hali davom etyapti.
 */
const POLICY = 'falcon_tenant_isolation';

export async function up(knex) {
  if (!(await knex.schema.hasTable('phone_calls'))) {
    await knex.schema.createTable('phone_calls', (t) => {
      t.uuid('id').primary().defaultTo(knex.raw('gen_random_uuid()'));
      t.text('tenant_id').notNullable().references('id').inTable('tenants').onDelete('CASCADE');
      t.string('external_id', 80).notNullable(); // Asterisk UNIQUEID
      t.string('phone', 20); // +998XXXXXXXXX; raqam yashirilgan bo'lsa bo'sh
      t.string('choice', 20); // qabul | narx | manzil
      t.string('answered_ext', 20);
      t.string('outcome', 20); // answered | missed | info
      t.timestamp('started_at').notNullable().defaultTo(knex.fn.now());
      t.timestamp('queued_at');
      t.timestamp('answered_at');
      t.timestamp('ended_at');
      t.timestamp('callback_at');
      t.string('callback_by', 150);
      t.string('callback_note', 500);
      t.bigInteger('appointment_id'); // appointments.id
      t.unique(['tenant_id', 'external_id']);
      t.index(['tenant_id', 'started_at']);
      t.index(['tenant_id', 'phone']);
    });
  }
  await knex.raw('ALTER TABLE phone_calls ENABLE ROW LEVEL SECURITY');
  await knex.raw(`DROP POLICY IF EXISTS ${POLICY} ON phone_calls`);
  await knex.raw(`
    CREATE POLICY ${POLICY} ON phone_calls
    FOR ALL
    USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), ''))
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), ''))
  `);
}

export async function down(knex) {
  await knex.schema.dropTableIfExists('phone_calls');
}
