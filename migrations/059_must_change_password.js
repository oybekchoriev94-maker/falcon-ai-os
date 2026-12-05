/**
 * Migratsiya 059: birinchi kirishda parolni almashtirish majburiyati.
 *
 * Klinika sozlamalaridan shifokorga login/parol berilganda (yoki parol
 * tiklanganda) parolni admin ko'rgan bo'ladi. Shuning uchun shifokor
 * birinchi kirishda o'z parolini o'rnatmaguncha tizimdan foydalana olmaydi.
 * Xodim taklif qilinganda (users) ham xuddi shu qoida.
 */

async function hasColumn(knex, table, column) {
  return knex.schema.hasColumn(table, column);
}

export async function up(knex) {
  for (const table of ['doctors', 'users']) {
    if (!(await hasColumn(knex, table, 'must_change_password'))) {
      await knex.raw(`ALTER TABLE ${table} ADD COLUMN must_change_password boolean NOT NULL DEFAULT false`);
    }
  }
}

export async function down(knex) {
  for (const table of ['doctors', 'users']) {
    if (await hasColumn(knex, table, 'must_change_password')) {
      await knex.raw(`ALTER TABLE ${table} DROP COLUMN must_change_password`);
    }
  }
}
