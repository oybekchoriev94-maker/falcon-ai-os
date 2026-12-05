/** Add staff-linked Telegram attendance events with one-time location capture. */
export async function up(knex) {
  await knex.schema.alterTable('attendance_events', (t) => {
    t.bigInteger('staff_member_id').references('id').inTable('staff_members').onDelete('SET NULL');
    t.decimal('latitude', 10, 7);
    t.decimal('longitude', 10, 7);
    t.float('location_accuracy_m');
  });

  await knex.raw(`
    ALTER TABLE attendance_events
    DROP CONSTRAINT IF EXISTS attendance_events_source_check
  `);
  await knex.raw(`
    ALTER TABLE attendance_events
    ADD CONSTRAINT attendance_events_source_check
    CHECK (source IN ('face', 'manual', 'telegram'))
  `);
  await knex.raw(`
    CREATE INDEX attendance_events_staff_day_idx
    ON attendance_events (tenant_id, staff_member_id, occurred_at DESC)
    WHERE staff_member_id IS NOT NULL
  `);
}

export async function down(knex) {
  await knex.raw('DROP INDEX IF EXISTS attendance_events_staff_day_idx');
  await knex.raw('ALTER TABLE attendance_events DROP CONSTRAINT IF EXISTS attendance_events_source_check');
  await knex.schema.alterTable('attendance_events', (t) => {
    t.dropColumn('staff_member_id');
    t.dropColumn('latitude');
    t.dropColumn('longitude');
    t.dropColumn('location_accuracy_m');
  });
}
