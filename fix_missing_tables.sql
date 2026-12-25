-- FIX: MISSING AUDIT TABLES
-- Run this in the Supabase SQL Editor to enable the audit trail.

-- 1. Create the Audit Logs Table
CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID,
    case_id UUID REFERENCES analysis_cases(id) ON DELETE CASCADE,
    query TEXT,
    prosecutor_findings TEXT,
    skeptic_critique TEXT,
    final_report TEXT,
    citations JSONB DEFAULT '[]',
    metadata JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Enable Row Level Security (RLS)
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- 3. Create RLS Policies
-- Allows users to see their own logs
DROP POLICY IF EXISTS "Users can view their own audit logs" ON audit_logs;
CREATE POLICY "Users can view their own audit logs"
    ON audit_logs FOR SELECT
    USING (auth.uid() = user_id);

-- Allows the system/app to save logs (including via service role)
DROP POLICY IF EXISTS "Users can insert their own audit logs" ON audit_logs;
CREATE POLICY "Users can insert their own audit logs"
    ON audit_logs FOR INSERT
    WITH CHECK (auth.uid() = user_id OR (auth.role() = 'service_role'));

-- 4. Verify/Fix Shared Intelligence Vault (Double check)
CREATE TABLE IF NOT EXISTS shared_intelligence_vault (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_id UUID NOT NULL REFERENCES analysis_cases(id) ON DELETE CASCADE,
    user_id UUID NOT NULL,
    finding_type TEXT NOT NULL,
    source_agent TEXT NOT NULL,
    content TEXT NOT NULL,
    confidence_score FLOAT DEFAULT 1.0,
    citations JSONB DEFAULT '[]',
    tags TEXT[] DEFAULT '{}',
    is_redundant BOOLEAN DEFAULT FALSE,
    is_verified BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE shared_intelligence_vault ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own case intelligence" ON shared_intelligence_vault;
CREATE POLICY "Users can view their own case intelligence" 
    ON shared_intelligence_vault FOR SELECT 
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own case intelligence" ON shared_intelligence_vault;
CREATE POLICY "Users can insert their own case intelligence" 
    ON shared_intelligence_vault FOR INSERT 
    WITH CHECK (auth.uid() = user_id OR (auth.role() = 'service_role'));

-- 5. Tables used by FOUNDRY CONSTRUCTION / FOUNDRY FIELD (apps/construction-report, apps/field-service-report)
CREATE TABLE IF NOT EXISTS construction_projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    project_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS site_observations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES construction_projects(id) ON DELETE CASCADE,
    user_id UUID NOT NULL,
    photo_path TEXT,
    notes TEXT DEFAULT '',
    is_compliant BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS field_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    client_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'in-progress',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS job_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID NOT NULL REFERENCES field_jobs(id) ON DELETE CASCADE,
    user_id UUID NOT NULL,
    photo_path TEXT,
    notes TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE construction_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE site_observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE field_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own construction projects" ON construction_projects;
CREATE POLICY "Users manage own construction projects" ON construction_projects
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own site observations" ON site_observations;
CREATE POLICY "Users manage own site observations" ON site_observations
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own field jobs" ON field_jobs;
CREATE POLICY "Users manage own field jobs" ON field_jobs
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users manage own job entries" ON job_entries;
CREATE POLICY "Users manage own job entries" ON job_entries
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Storage buckets used for on-site photos (public URLs are rendered in the print template)
INSERT INTO storage.buckets (id, name, public)
VALUES ('site-photos', 'site-photos', TRUE), ('field-photos', 'field-photos', TRUE)
ON CONFLICT (id) DO NOTHING;
