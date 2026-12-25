-- MIGRATION: keep data from the renamed audit table and vault column.
-- Safe to run more than once. Run this on an existing database before you
-- deploy the code that reads `audit_logs` and `shared_intelligence_vault.is_redundant`.

DO $$
BEGIN
    IF to_regclass('public.forensic_audit_logs') IS NOT NULL
       AND to_regclass('public.audit_logs') IS NULL THEN
        ALTER TABLE public.forensic_audit_logs RENAME TO audit_logs;
    END IF;

    IF to_regclass('public.idx_forensic_audit_logs_case_id') IS NOT NULL
       AND to_regclass('public.idx_audit_logs_case_id') IS NULL THEN
        ALTER INDEX public.idx_forensic_audit_logs_case_id RENAME TO idx_audit_logs_case_id;
    END IF;
END $$;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'shared_intelligence_vault'
          AND column_name = 'muda_flag'
    ) AND NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'shared_intelligence_vault'
          AND column_name = 'is_redundant'
    ) THEN
        ALTER TABLE public.shared_intelligence_vault RENAME COLUMN muda_flag TO is_redundant;
    END IF;
END $$;
