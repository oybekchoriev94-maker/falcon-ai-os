/**
 * Migratsiya 073: telefonda Aziza bilan suhbat.
 *
 * Ovoz SAQLANMAYDI, faqat matn; u ham 30 kundan keyin o'chiriladi
 * (backend/services/aziza-calls.js).
 */
export async function up(knex) {
  await knex.raw(`
    ALTER TABLE phone_calls
      ADD COLUMN IF NOT EXISTS ai_id uuid,
      ADD COLUMN IF NOT EXISTS ai_at timestamptz,
      ADD COLUMN IF NOT EXISTS ai_next varchar(20),
      ADD COLUMN IF NOT EXISTS ai_state jsonb,
      ADD COLUMN IF NOT EXISTS ai_transcript jsonb
  `);
  await knex.raw('CREATE UNIQUE INDEX IF NOT EXISTS phone_calls_ai_id_idx ON phone_calls (ai_id) WHERE ai_id IS NOT NULL');
}

export async function down(knex) {
  await knex.raw(`
    ALTER TABLE phone_calls
      DROP COLUMN IF EXISTS ai_id, DROP COLUMN IF EXISTS ai_at, DROP COLUMN IF EXISTS ai_next,
      DROP COLUMN IF EXISTS ai_state, DROP COLUMN IF EXISTS ai_transcript
  `);
}
