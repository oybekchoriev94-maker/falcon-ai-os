/**
 * Migratsiya 057: Telegram bot matnlaridagi klinika ma'lumotlarini kodlardan
 * bazaga ko'chirish (SaaS: har bir klinika o'z profilini o'zi boshqaradi).
 *
 * Bot endi quyidagilarni `clinic_settings` dan o'qiydi:
 *   legal_name, call_center, working_hours, payment_qr_url
 * Nom, manzil va telefon — `tenants` jadvalidan.
 *
 * Oqtosh klinikasi uchun avval server.js ga yozilgan qiymatlar shu yerda
 * saqlanadi, shunda uning boti avvalgidek ishlashda davom etadi.
 * Mavjud qiymatlar ustidan yozilmaydi (idempotent).
 */

const OQTOSH_SETTINGS = {
  legal_name: '"Gulnigor Shifomed" XK',
  call_center: '11-52',
  working_hours: "24/7 (Statsionar va Tug'ruqxona tunu-kun ochiq)",
  payment_qr_url: '/uploads/payment-qr/oqtosh-uzqr-flyer.jpg',
};

export async function up(knex) {
  const tenant = await knex('tenants').where({ code: 'oqtosh' }).first('id', 'address', 'phone');
  if (!tenant) return;

  for (const [key, value] of Object.entries(OQTOSH_SETTINGS)) {
    await knex.raw(
      `INSERT INTO clinic_settings (tenant_id, key, value, updated_at)
       VALUES (?, ?, ?, NOW())
       ON CONFLICT (tenant_id, key) DO NOTHING`,
      [tenant.id, key, value]
    );
  }

  const patch = {};
  if (!tenant.address) patch.address = "Surxondaryo viloyati, Oqtosh shaharchasi";
  if (!tenant.phone) patch.phone = '+998 97 243 01 24';
  if (Object.keys(patch).length) await knex('tenants').where({ id: tenant.id }).update(patch);
}

export async function down() {
  // Ma'lumot migratsiyasi — orqaga qaytarishda klinika sozlamalari o'chirilmaydi.
}
