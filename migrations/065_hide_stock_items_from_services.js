/**
 * Migratsiya 065: xizmatlar katalogidagi ombor mollari (dori, shprits, zond ...) nofaol qilinadi.
 * Ular DIGIMED importida "Dori-darmon va muolajalar" turkumi bilan tushib, bemor kioski va
 * panelda xizmat bo'lib ko'ringan. O'chirilmaydi — eski yozuvlardagi bog'lanishlar saqlanadi.
 */
export async function up(knex) {
  await knex('services_catalog').where('category', 'Dori-darmon va muolajalar').update({ active: false });
}

export async function down(knex) {
  await knex('services_catalog').where('category', 'Dori-darmon va muolajalar').update({ active: true });
}
