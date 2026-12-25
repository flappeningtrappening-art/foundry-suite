-- THE FOUNDRY | COMPLETE DATABASE SETUP FOR A NEW SUPABASE PROJECT
-- ================================================================
-- Run this one file in the Supabase SQL Editor on a new (empty) project.
-- It creates every table, index, RLS policy, RPC function, storage bucket,
-- and storage policy that the apps and the Python service use.
-- Safe to run again: all objects use IF NOT EXISTS or DROP + CREATE.
-- Do NOT run the older *.sql patch files on a new database afterward.
-- ================================================================

SET search_path = public, extensions;

-- 0. EXTENSIONS
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

-- 1. CORE TABLES
-- ================================================================

-- Cases shown in the dashboards and Foundry Console.
CREATE TABLE IF NOT EXISTS public.analysis_cases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Uploaded documents. case_id is optional: Realty, Outreach, and Foundry X
-- upload documents without a case.
CREATE TABLE IF NOT EXISTS public.case_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_id UUID REFERENCES public.analysis_cases(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    file_name TEXT NOT NULL,
    file_type TEXT,
    storage_path TEXT,
    metadata JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Embedded text chunks searched by the Python service.
CREATE TABLE IF NOT EXISTS public.document_sections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL REFERENCES public.case_documents(id) ON DELETE CASCADE,
    case_id UUID REFERENCES public.analysis_cases(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    embedding extensions.vector(1024),
    metadata JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    fts tsvector GENERATED ALWAYS AS (to_tsvector('english', content)) STORED
);

-- Legacy findings table. No current app reads it, but older SQL patches
-- add an index and a policy to it, so it exists to keep those scripts valid.
CREATE TABLE IF NOT EXISTS public.analysis_findings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_id UUID REFERENCES public.analysis_cases(id) ON DELETE CASCADE,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    content TEXT DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Writing styles (Voice Lab).
CREATE TABLE IF NOT EXISTS public.voice_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.voice_samples (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID NOT NULL REFERENCES public.voice_profiles(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Stripe Pro subscription. Written by the Stripe webhook (service role).
CREATE TABLE IF NOT EXISTS public.subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    stripe_customer_id TEXT,
    stripe_subscription_id TEXT UNIQUE,
    status TEXT NOT NULL DEFAULT 'inactive',
    price_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Free-tier usage counter (3 generations per tool per day).
CREATE TABLE IF NOT EXISTS public.usage_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    tool_name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Findings shared between agents and cases.
CREATE TABLE IF NOT EXISTS public.shared_intelligence_vault (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_id UUID NOT NULL REFERENCES public.analysis_cases(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    finding_type TEXT NOT NULL,
    source_agent TEXT NOT NULL,
    content TEXT NOT NULL,
    confidence_score FLOAT DEFAULT 1.0,
    citations JSONB NOT NULL DEFAULT '[]',
    tags TEXT[] NOT NULL DEFAULT '{}',
    is_redundant BOOLEAN NOT NULL DEFAULT FALSE,
    is_verified BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Full record of each analysis run (Prosecutor / Skeptic / Judge).
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    case_id UUID REFERENCES public.analysis_cases(id) ON DELETE CASCADE,
    query TEXT,
    prosecutor_findings TEXT,
    skeptic_critique TEXT,
    final_report TEXT,
    citations JSONB NOT NULL DEFAULT '[]',
    metadata JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Field report apps: construction-report and field-service-report.
CREATE TABLE IF NOT EXISTS public.construction_projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    project_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.site_observations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES public.construction_projects(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    photo_path TEXT,
    notes TEXT DEFAULT '',
    is_compliant BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.field_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    client_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'in-progress',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.job_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID NOT NULL REFERENCES public.field_jobs(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    photo_path TEXT,
    notes TEXT DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- If this database was made with the earlier 768-dimension script, clear the
-- old vectors and change the column to 1024 dimensions. ZhipuAI embedding-3
-- does not support 768 dimensions. Upload the documents again after this.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM pg_attribute a
        JOIN pg_class c ON c.oid = a.attrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relname = 'document_sections'
          AND a.attname = 'embedding'
          AND NOT a.attisdropped
          AND format_type(a.atttypid, a.atttypmod) = 'vector(768)'
    ) THEN
        TRUNCATE TABLE public.document_sections;
        ALTER TABLE public.document_sections
            ALTER COLUMN embedding TYPE extensions.vector(1024);
    END IF;
END
$$;

-- 2. INDEXES
-- ================================================================
CREATE INDEX IF NOT EXISTS idx_analysis_cases_user_id ON public.analysis_cases(user_id);
CREATE INDEX IF NOT EXISTS idx_analysis_findings_case_id ON public.analysis_findings(case_id);
CREATE INDEX IF NOT EXISTS idx_case_documents_case_id ON public.case_documents(case_id);
CREATE INDEX IF NOT EXISTS idx_case_documents_user_id ON public.case_documents(user_id);
CREATE INDEX IF NOT EXISTS idx_document_sections_case_id ON public.document_sections(case_id);
CREATE INDEX IF NOT EXISTS idx_document_sections_document_id ON public.document_sections(document_id);
CREATE INDEX IF NOT EXISTS idx_document_sections_user_id ON public.document_sections(user_id);
CREATE INDEX IF NOT EXISTS idx_document_sections_fts ON public.document_sections USING GIN(fts);
CREATE INDEX IF NOT EXISTS idx_document_sections_embedding_hnsw ON public.document_sections
    USING hnsw (embedding vector_cosine_ops) WITH (m = 16, ef_construction = 64);
CREATE INDEX IF NOT EXISTS idx_audit_logs_case_id ON public.audit_logs(case_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON public.audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_user_id ON public.subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_usage_logs_user_id ON public.usage_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_usage_logs_tool_created ON public.usage_logs(user_id, tool_name, created_at);
CREATE INDEX IF NOT EXISTS idx_voice_profiles_user_id ON public.voice_profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_voice_samples_profile_id ON public.voice_samples(profile_id);
CREATE INDEX IF NOT EXISTS idx_voice_samples_user_id ON public.voice_samples(user_id);
CREATE INDEX IF NOT EXISTS idx_shared_intel_case_id ON public.shared_intelligence_vault(case_id);
CREATE INDEX IF NOT EXISTS idx_shared_intel_tags ON public.shared_intelligence_vault USING GIN(tags);
CREATE INDEX IF NOT EXISTS idx_construction_projects_user_id ON public.construction_projects(user_id);
CREATE INDEX IF NOT EXISTS idx_site_observations_project_id ON public.site_observations(project_id);
CREATE INDEX IF NOT EXISTS idx_field_jobs_user_id ON public.field_jobs(user_id);
CREATE INDEX IF NOT EXISTS idx_job_entries_job_id ON public.job_entries(job_id);

-- 3. ROW LEVEL SECURITY
-- ================================================================
-- Users see and edit their own rows. The Python service uses the
-- service_role key, which bypasses RLS.

ALTER TABLE public.analysis_cases ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own cases" ON public.analysis_cases;
CREATE POLICY "Users manage own cases" ON public.analysis_cases
    FOR ALL
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

ALTER TABLE public.analysis_findings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users view findings for own cases" ON public.analysis_findings;
CREATE POLICY "Users view findings for own cases" ON public.analysis_findings
    FOR SELECT USING (user_id = (SELECT auth.uid()));

ALTER TABLE public.case_documents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Foundry User Access" ON public.case_documents;
DROP POLICY IF EXISTS "Users manage own case documents" ON public.case_documents;
DROP POLICY IF EXISTS "Users can view their own documents" ON public.case_documents;
DROP POLICY IF EXISTS "Users can insert their own documents" ON public.case_documents;
DROP POLICY IF EXISTS "Users can delete their own documents" ON public.case_documents;
DROP POLICY IF EXISTS "Service role can do everything" ON public.case_documents;
CREATE POLICY "Foundry User Access" ON public.case_documents
    FOR ALL
    USING ((user_id = (SELECT auth.uid())) OR (auth.role() = 'service_role'))
    WITH CHECK ((user_id = (SELECT auth.uid())) OR (auth.role() = 'service_role'));

ALTER TABLE public.document_sections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view own document sections" ON public.document_sections;
CREATE POLICY "Users can view own document sections" ON public.document_sections
    FOR SELECT USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "Service role manages document sections" ON public.document_sections;
CREATE POLICY "Service role manages document sections" ON public.document_sections
    FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');

ALTER TABLE public.voice_profiles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage their own profiles" ON public.voice_profiles;
CREATE POLICY "Users can manage their own profiles" ON public.voice_profiles
    FOR ALL
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

ALTER TABLE public.voice_samples ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage their own samples" ON public.voice_samples;
CREATE POLICY "Users can manage their own samples" ON public.voice_samples
    FOR ALL
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "users can view own subscription" ON public.subscriptions;
CREATE POLICY "users can view own subscription" ON public.subscriptions
    FOR SELECT USING (user_id = (SELECT auth.uid()));

ALTER TABLE public.usage_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view own usage" ON public.usage_logs;
CREATE POLICY "Users can view own usage" ON public.usage_logs
    FOR SELECT USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "Users can insert own usage" ON public.usage_logs;
CREATE POLICY "Users can insert own usage" ON public.usage_logs
    FOR INSERT WITH CHECK (user_id = (SELECT auth.uid()));

ALTER TABLE public.shared_intelligence_vault ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view their own case intelligence" ON public.shared_intelligence_vault;
CREATE POLICY "Users can view their own case intelligence" ON public.shared_intelligence_vault
    FOR SELECT USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "Users can insert their own case intelligence" ON public.shared_intelligence_vault;
CREATE POLICY "Users can insert their own case intelligence" ON public.shared_intelligence_vault
    FOR INSERT WITH CHECK ((user_id = (SELECT auth.uid())) OR (auth.role() = 'service_role'));

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view their own audit logs" ON public.audit_logs;
CREATE POLICY "Users can view their own audit logs" ON public.audit_logs
    FOR SELECT USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS "Users can insert their own audit logs" ON public.audit_logs;
CREATE POLICY "Users can insert their own audit logs" ON public.audit_logs
    FOR INSERT WITH CHECK ((user_id = (SELECT auth.uid())) OR (auth.role() = 'service_role'));

ALTER TABLE public.construction_projects ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own construction projects" ON public.construction_projects;
CREATE POLICY "Users manage own construction projects" ON public.construction_projects
    FOR ALL USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

ALTER TABLE public.site_observations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own site observations" ON public.site_observations;
CREATE POLICY "Users manage own site observations" ON public.site_observations
    FOR ALL USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

ALTER TABLE public.field_jobs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own field jobs" ON public.field_jobs;
CREATE POLICY "Users manage own field jobs" ON public.field_jobs
    FOR ALL USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

ALTER TABLE public.job_entries ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users manage own job entries" ON public.job_entries;
CREATE POLICY "Users manage own job entries" ON public.job_entries
    FOR ALL USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

-- 4. RPC FUNCTIONS
-- ================================================================
DROP FUNCTION IF EXISTS public.match_document_sections(vector, double precision, integer, uuid);
DROP FUNCTION IF EXISTS public.match_document_sections(vector, double precision, integer, uuid, uuid);
DROP FUNCTION IF EXISTS public.hybrid_search(text, vector, integer, double precision, double precision, integer);

CREATE OR REPLACE FUNCTION public.match_document_sections (
    query_embedding vector(1024),
    match_threshold float,
    match_count int,
    filter_case_id uuid,
    filter_user_id uuid DEFAULT NULL
)
RETURNS TABLE (
    id uuid,
    document_id uuid,
    content text,
    similarity float,
    file_name text
)
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
BEGIN
    RETURN QUERY
    SELECT
        document_sections.id,
        document_sections.document_id,
        document_sections.content,
        1 - (document_sections.embedding <=> query_embedding) AS similarity,
        case_documents.file_name
    FROM public.document_sections
    JOIN public.case_documents ON document_sections.document_id = case_documents.id
    WHERE 1 - (document_sections.embedding <=> query_embedding) > match_threshold
      AND (document_sections.case_id = filter_case_id OR filter_case_id = '00000000-0000-0000-0000-000000000000')
      AND (filter_user_id IS NULL OR case_documents.user_id = filter_user_id)
    ORDER BY document_sections.embedding <=> query_embedding
    LIMIT match_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.hybrid_search(
    query_text text,
    query_embedding vector(1024),
    match_count int,
    full_text_weight float DEFAULT 1.0,
    semantic_weight float DEFAULT 1.0,
    rrf_k int DEFAULT 50
)
RETURNS SETOF public.document_sections
LANGUAGE sql
SET search_path = public, extensions
AS $$
WITH full_text AS (
    SELECT
        id,
        ROW_NUMBER() OVER (ORDER BY ts_rank_cd(fts, websearch_to_tsquery(query_text)) DESC) AS rank_ix
    FROM public.document_sections
    WHERE fts @@ websearch_to_tsquery(query_text)
    ORDER BY rank_ix
    LIMIT LEAST(match_count, 30) * 2
),
semantic AS (
    SELECT
        id,
        ROW_NUMBER() OVER (ORDER BY embedding <=> query_embedding) AS rank_ix
    FROM public.document_sections
    ORDER BY rank_ix
    LIMIT LEAST(match_count, 30) * 2
)
SELECT document_sections.*
FROM full_text
FULL OUTER JOIN semantic ON full_text.id = semantic.id
JOIN public.document_sections ON COALESCE(full_text.id, semantic.id) = document_sections.id
ORDER BY
    COALESCE(1.0 / (rrf_k + full_text.rank_ix), 0.0) * full_text_weight +
    COALESCE(1.0 / (rrf_k + semantic.rank_ix), 0.0) * semantic_weight DESC
LIMIT LEAST(match_count, 30);
$$;

-- 5. STORAGE BUCKETS AND POLICIES
-- ================================================================
-- case-files: private uploads for documents.
-- site-photos and field-photos: public photos shown in reports.
INSERT INTO storage.buckets (id, name, public)
VALUES
    ('case-files', 'case-files', FALSE),
    ('site-photos', 'site-photos', TRUE),
    ('field-photos', 'field-photos', TRUE)
ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public;

-- Every app uploads to a path that starts with the user's id:
--   <user_id>/<case_id or app name>/<timestamp>-<file name>
-- "Member of" style policies: users can only touch files in their own folder.
DROP POLICY IF EXISTS "Users read own uploaded files" ON storage.objects;
CREATE POLICY "Users read own uploaded files" ON storage.objects
    FOR SELECT TO authenticated
    USING (
        bucket_id IN ('case-files', 'site-photos', 'field-photos')
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    );

DROP POLICY IF EXISTS "Users upload own files" ON storage.objects;
CREATE POLICY "Users upload own files" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id IN ('case-files', 'site-photos', 'field-photos')
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    );

DROP POLICY IF EXISTS "Users update own files" ON storage.objects;
CREATE POLICY "Users update own files" ON storage.objects
    FOR UPDATE TO authenticated
    USING (
        bucket_id IN ('case-files', 'site-photos', 'field-photos')
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    )
    WITH CHECK (
        bucket_id IN ('case-files', 'site-photos', 'field-photos')
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    );

DROP POLICY IF EXISTS "Users delete own files" ON storage.objects;
CREATE POLICY "Users delete own files" ON storage.objects
    FOR DELETE TO authenticated
    USING (
        bucket_id IN ('case-files', 'site-photos', 'field-photos')
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    );

-- 6. VERIFY
-- ================================================================
-- Expect: tables_created = 14, functions_created = 2, buckets_created = 3.
SELECT
    (SELECT count(*) FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN (
            'analysis_cases', 'case_documents', 'document_sections', 'analysis_findings',
            'voice_profiles', 'voice_samples', 'subscriptions', 'usage_logs',
            'shared_intelligence_vault', 'audit_logs', 'construction_projects',
            'site_observations', 'field_jobs', 'job_entries'
        )) AS tables_created,
    (SELECT count(*) FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname IN ('match_document_sections', 'hybrid_search')) AS functions_created,
    (SELECT count(*) FROM storage.buckets
      WHERE id IN ('case-files', 'site-photos', 'field-photos')) AS buckets_created;
