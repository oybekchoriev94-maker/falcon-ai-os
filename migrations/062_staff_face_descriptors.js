/**
 * Migratsiya 062: xodimning yuz "izi" (face-api 128-o'lchamli descriptor).
 *
 * Telegram mini-app yuzni TELEFONDA tahlil qiladi, server esa shu izlarni ro'yxatdan
 * o'tgan izlar bilan solishtiradi. Izlar BIOMETRIK ma'lumot: API ular hech qachon qaytarmaydi.
 * NULL = yuz hali ro'yxatdan o'tmagan (eski `face_enrolled` faqat surat bor degani edi).
 */
async function hasColumn(knex, table, column) {
  const r = await knex.raw(
    `SELECT 1 FROM information_schema.columns WHERE table_name = ? AND column_name = ?`,
    [table, column]
  );
  return r.rows.length > 0;
}

export async function up(knex) {
  if (!(await hasColumn(knex, 'staff_members', 'face_descriptors'))) {
    await knex.raw('ALTER TABLE staff_members ADD COLUMN face_descriptors jsonb');
  }
  if (!(await hasColumn(knex, 'staff_members', 'face_enrolled_at'))) {
    await knex.raw('ALTER TABLE staff_members ADD COLUMN face_enrolled_at timestamptz');
  }
}

export async function down(knex) {
  await knex.raw('ALTER TABLE staff_members DROP COLUMN IF EXISTS face_descriptors');
  await knex.raw('ALTER TABLE staff_members DROP COLUMN IF EXISTS face_enrolled_at');
}
