/** Store one attendance geofence center per tenant; attendance radius is 100m. */
export async function up(knex) {
  await knex.schema.alterTable('tenants', (t) => {
    t.decimal('attendance_latitude', 10, 7);
    t.decimal('attendance_longitude', 10, 7);
  });
}

export async function down(knex) {
  await knex.schema.alterTable('tenants', (t) => {
    t.dropColumn('attendance_latitude');
    t.dropColumn('attendance_longitude');
  });
}
