// Xodim yuzini (biometrik ma'lumot) kiritishdan oldin bergan roziligi vaqti.
export async function up(knex) {
  await knex.raw('ALTER TABLE staff_members ADD COLUMN IF NOT EXISTS face_consent_at TIMESTAMPTZ');
}

export async function down(knex) {
  await knex.raw('ALTER TABLE staff_members DROP COLUMN IF EXISTS face_consent_at');
}
