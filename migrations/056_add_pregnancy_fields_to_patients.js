/**
 * Migration 056: Add pregnancy fields to patients and telegram_users
 * Supports Aziza AI gestational age tracking, LTV retention, and proactive care reminders
 */
export async function up(knex) {
  await knex.raw(`
    ALTER TABLE patients
    ADD COLUMN IF NOT EXISTS pregnancy_weeks INTEGER DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS lmp_date DATE DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS edd_date DATE DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS pregnancy_updated_at TIMESTAMPTZ DEFAULT NULL;

    ALTER TABLE telegram_users
    ADD COLUMN IF NOT EXISTS pregnancy_weeks INTEGER DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS lmp_date DATE DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS edd_date DATE DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS pregnancy_updated_at TIMESTAMPTZ DEFAULT NULL;
  `);
}

export async function down(knex) {
  await knex.raw(`
    ALTER TABLE patients
    DROP COLUMN IF EXISTS pregnancy_weeks,
    DROP COLUMN IF EXISTS lmp_date,
    DROP COLUMN IF EXISTS edd_date,
    DROP COLUMN IF EXISTS pregnancy_updated_at;

    ALTER TABLE telegram_users
    DROP COLUMN IF EXISTS pregnancy_weeks,
    DROP COLUMN IF EXISTS lmp_date,
    DROP COLUMN IF EXISTS edd_date,
    DROP COLUMN IF EXISTS pregnancy_updated_at;
  `);
}
