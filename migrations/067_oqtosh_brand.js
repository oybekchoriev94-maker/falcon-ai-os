/**
 * Oqtosh Klinikasi — logotip, manzil va ijtimoiy tarmoqlar (DIGIMED'dagidek).
 * Chek, kiosk va panel shu qiymatlarni o'qiydi.
 *
 * Klinika o'zi kiritgan qiymat ustidan yozilmaydi. "Oqtosh Klinikasi"
 * bo'lmagan bazada hech narsa qilmaydi.
 */

const SETTINGS = {
  logo_url: '/brand/oqtosh-logo.png',
  socials: '@oqtosh_klinika, @surgeon_bexruz',
};
const ADDRESS = 'Surxondaryo viloyati, Termiz tumani, Quyoshli yurt mahallasi';

export async function seedBrand(knex, tenantId) {
  for (const [key, value] of Object.entries(SETTINGS)) {
    await knex('clinic_settings')
      .insert({ tenant_id: tenantId, key, value })
      .onConflict(['tenant_id', 'key'])
      .ignore();
  }
  await knex('tenants')
    .where({ id: tenantId })
    .whereRaw("COALESCE(address, '') = ''")
    .update({ address: ADDRESS });
}

export async function up(knex) {
  const tenant = await knex('tenants').where('name', 'Oqtosh Klinikasi').first('id');
  if (!tenant) {
    console.log('[067] "Oqtosh Klinikasi" tenant topilmadi — o\'tkazib yuborildi');
    return;
  }
  await seedBrand(knex, tenant.id);
}

export async function down() {}
