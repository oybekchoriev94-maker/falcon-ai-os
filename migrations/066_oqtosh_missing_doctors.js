/**
 * Oqtosh Klinikasi — yetishmayotgan shifokorlar va "Shifokor qabuli" bo'limi.
 *
 * 1) 033 ro'yxatiga kirmay qolgan shifokorlar: UZI mutaxassisi va ikki terapevt.
 *    UZI xizmatlariga tegilmaydi — kiosk ularni 'UZI' toifasi orqali
 *    'uzi' ixtisosli shifokorga o'zi bog'laydi.
 * 2) Qabul xizmatlari `is_consultation` bilan belgilanmagan edi, shu sababli
 *    kioskdagi "Shifokor qabuli" bo'limi bo'sh chiqardi.
 *
 * Qayta ishga tushsa dublikat yaratmaydi va mavjud jadvalni o'zgartirmaydi.
 * "Oqtosh Klinikasi" bo'lmagan bazada hech narsa qilmaydi.
 */

export const DOCTORS = [
  { firstName: 'Barno', lastName: 'Musayeva', specialization: 'uzi' },
  // DIGIMED'da ismi faqat bosh harflar bilan yozilgan ("Менглиқулов М. Қ")
  { firstName: 'M.', lastName: 'Mengliqulov', specialization: 'terapevt' },
  { firstName: 'Asqar', lastName: 'Abduraimov', specialization: 'terapevt' },
];

const THERAPIST_SERVICE = {
  name: 'Terapevt qabuli', price: 80000, specialty: 'terapevt', duration_min: 20,
};

const CONSULT_CATEGORY = 'Shifokor qabuli';
const WORK_DAYS = [1, 2, 3, 4, 5, 6];

const norm = (s) => String(s || '').toLowerCase().replace(/[‘’ʻʼ`']/g, '').trim();

/** Ism va familiya o'rni almashib kiritilgan bo'lsa ham o'sha odam. */
const sameName = (row, d) => {
  const [a, b] = [norm(row.first_name), norm(row.last_name)];
  const [f, l] = [norm(d.firstName), norm(d.lastName)];
  return (a === f && b === l) || (a === l && b === f);
};

export async function seedTenant(knex, tenantId) {
  const existing = await knex('doctors').where({ tenant_id: tenantId })
    .select('first_name', 'last_name', 'specialization');

  for (const d of DOCTORS) {
    if (existing.some((row) => row.specialization === d.specialization && sameName(row, d))) continue;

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

  // Klinika narxni o'zi o'zgartirgan bo'lsa, ustidan yozmaymiz
  const therapist = await knex('services_catalog').where({ tenant_id: tenantId })
    .whereRaw('lower(name) = ?', [THERAPIST_SERVICE.name.toLowerCase()])
    .first('id');
  if (!therapist) {
    await knex('services_catalog').insert({
      id: knex.raw('gen_random_uuid()'),
      tenant_id: tenantId, ...THERAPIST_SERVICE,
      category: CONSULT_CATEGORY, is_consultation: true, active: true,
    });
  }

  await knex('services_catalog')
    .where({ tenant_id: tenantId })
    .whereIn('category', ['Qabul', CONSULT_CATEGORY])
    .update({ is_consultation: true, category: CONSULT_CATEGORY });
}

export async function up(knex) {
  const tenant = await knex('tenants').where('name', 'Oqtosh Klinikasi').first('id');
  if (!tenant) {
    console.log('[066] "Oqtosh Klinikasi" tenant topilmadi — o\'tkazib yuborildi');
    return;
  }
  await seedTenant(knex, tenant.id);
}

// Orqaga qaytarilmaydi: shifokorlarga bronlar bog'langan bo'lishi mumkin.
export async function down() {}
