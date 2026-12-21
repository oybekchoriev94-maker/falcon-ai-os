/**
 * Migratsiya 063: davomat mini-app ishlatadigan, lekin hech bir migratsiyada yaratilmagan
 * staff_members ustunlari.
 *
 * Kod (backend/routes/attendance.js, tma.js) photo_url, face_enrolled va current_shift'ni
 * o'qiydi/yozadi, lekin bazada ular yo'q edi: mini-app "column sm.photo_url does not exist"
 * bilan 500 qaytardi (klinika serveri, 2026-12-21).
 */
async function addIfMissing(knex, column, ddl) {
  const r = await knex.raw(
    `SELECT 1 FROM information_schema.columns WHERE table_name = 'staff_members' AND column_name = ?`,
    [column]
  );
  if (!r.rows.length) await knex.raw(ddl);
}

export async function up(knex) {
  if (!(await knex.schema.hasTable('staff_members'))) return;
  await addIfMissing(knex, 'photo_url', 'ALTER TABLE staff_members ADD COLUMN photo_url text');
  await addIfMissing(knex, 'face_enrolled', 'ALTER TABLE staff_members ADD COLUMN face_enrolled boolean NOT NULL DEFAULT false');
  await addIfMissing(knex, 'current_shift', "ALTER TABLE staff_members ADD COLUMN current_shift varchar(20) NOT NULL DEFAULT 'day'");
}

export async function down(knex) {
  await knex.raw('ALTER TABLE staff_members DROP COLUMN IF EXISTS photo_url');
  await knex.raw('ALTER TABLE staff_members DROP COLUMN IF EXISTS face_enrolled');
  await knex.raw('ALTER TABLE staff_members DROP COLUMN IF EXISTS current_shift');
}
