/**
 * Aziza AI Hybrid Search Knowledge Base (RAG)
 * Table: aziza_knowledge_base
 * Extensions: pg_trgm, unaccent
 */
export async function up(knex) {
  // 1. Extensions
  await knex.raw('CREATE EXTENSION IF NOT EXISTS pg_trgm;');
  await knex.raw('CREATE EXTENSION IF NOT EXISTS unaccent;');

  // 2. Table
  await knex.raw(`
    CREATE TABLE IF NOT EXISTS aziza_knowledge_base (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      clinic_id VARCHAR(100) DEFAULT 'oqtosh',
      category VARCHAR(50) NOT NULL,
      title VARCHAR(255) NOT NULL,
      keywords TEXT[] DEFAULT '{}'::TEXT[],
      content TEXT NOT NULL,
      triage_hint VARCHAR(20) DEFAULT NULL,
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  // 3. Generated Column for FTS
  await knex.raw(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'aziza_knowledge_base' AND column_name = 'tsv'
      ) THEN
        ALTER TABLE aziza_knowledge_base
        ADD COLUMN tsv tsvector
        GENERATED ALWAYS AS (to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(content, ''))) STORED;
      END IF;
    END $$;
  `);

  // 4. Fast Indices
  await knex.raw(`
    CREATE INDEX IF NOT EXISTS idx_aziza_kb_category_active ON aziza_knowledge_base(category, is_active);
    CREATE INDEX IF NOT EXISTS idx_aziza_kb_clinic ON aziza_knowledge_base(clinic_id);
    CREATE INDEX IF NOT EXISTS idx_aziza_kb_keywords ON aziza_knowledge_base USING gin(keywords);
    CREATE INDEX IF NOT EXISTS idx_aziza_kb_trgm_title ON aziza_knowledge_base USING gin(title gin_trgm_ops);
    CREATE INDEX IF NOT EXISTS idx_aziza_kb_trgm_content ON aziza_knowledge_base USING gin(content gin_trgm_ops);
    CREATE INDEX IF NOT EXISTS idx_aziza_kb_tsv ON aziza_knowledge_base USING gin(tsv);
  `);

  // 5. App Role Permissions
  await knex.raw(`
    DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'falcon_app') THEN
        GRANT ALL PRIVILEGES ON TABLE aziza_knowledge_base TO falcon_app;
      END IF;
      GRANT ALL PRIVILEGES ON TABLE aziza_knowledge_base TO public;
    END $$;
  `);
}

export async function down(knex) {
  await knex.raw('DROP TABLE IF EXISTS aziza_knowledge_base CASCADE;');
}
