/**
 * Oqtosh Klinikasi — rentgen va laboratoriya xodimlari.
 *
 * Ular kiritilmagani uchun kioskda rentgen yoki tahlil tanlansa, bemorga
 * HAMMA shifokor taklif qilinardi. Terapevt "M. Mengliqulov"ning ismi ham
 * to'ldiriladi.
 *
 * Qayta ishga tushsa dublikat yaratmaydi. "Oqtosh Klinikasi" bo'lmagan
 * bazada hech narsa qilmaydi.
 */

export const DOCTORS = [
  { firstName: 'Ortiq', lastName: 'Qurbonov', specialization: 'rentgen' },
  { firstName: 'Mansur', lastName: 'Mengliqulov', specialization: 'laborant' },
  { firstName: 'Salomat', lastName: 'Mingniyazova', specialization: 'laborant' },
];

const WORK_DAYS = [1, 2, 3, 4, 5, 6];

export async function seedTenant(knex, tenantId) {
  await knex('doctors')
    .where({ tenant_id: tenantId, first_name: 'M.', last_name: 'Mengliqulov' })
    .update({ first_name: 'Mansur' });

  for (const d of DOCTORS) {
    const existing = await knex('doctors')
      .where({ tenant_id: tenantId, specialization: d.specialization })
      .whereRaw('lower(first_name) = ? AND lower(last_name) = ?',
        [d.firstName.toLowerCase(), d.lastName.toLowerCase()])
      .first('id');
    if (existing) continue;

    const [inserted] = await knex('doctors').insert({
      id: knex.raw('gen_random_uuid()'),
      tenant_id: tenantId, first_name: d.firstName, last_name: d.lastName,
      specialization: d.specialization, specialty: d.specialization, status: 'Faol',
    }).returning('id');

    for (const dow of WORK_DAYS) {
      await knex('doctor_schedules')
        .insert({
          tenant_id: tenantId, doctor_id: inserted.id, day_of_week: dow,
          start_time: '08:00', end_time: '17:00', slot_duration: 30,
        })
        .onConflict(['tenant_id', 'doctor_id', 'day_of_week'])
        .ignore();
    }
  }
}

export async function up(knex) {
  const tenant = await knex('tenants').where('name', 'Oqtosh Klinikasi').first('id');
  if (!tenant) {
    console.log('[068] "Oqtosh Klinikasi" tenant topilmadi — o\'tkazib yuborildi');
    return;
  }
  await seedTenant(knex, tenant.id);
}

export async function down() {}
