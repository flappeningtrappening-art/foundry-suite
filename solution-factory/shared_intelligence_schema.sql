-- SHARED FINDINGS VAULT
-- Findings saved by one agent are available to the other agents.
-- This prevents duplicate work.

CREATE TABLE IF NOT EXISTS shared_intelligence_vault (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_id UUID NOT NULL REFERENCES analysis_cases(id) ON DELETE CASCADE,
    user_id UUID NOT NULL,
    
    -- Metadata on the finding
    finding_type TEXT NOT NULL, -- e.g., 'fact', 'contradiction', 'anomaly', 'entity_profile'
    source_agent TEXT NOT NULL, -- e.g., 'INTEL', 'X', 'REALTY', 'OUTREACH'
    
    -- The Core Finding
    content TEXT NOT NULL,
    confidence_score FLOAT DEFAULT 1.0, -- Normalized 0.0 to 1.0
    
    -- Evidence and citations
    citations JSONB DEFAULT '[]', -- List of {file_name, page, snippet}
    tags TEXT[] DEFAULT '{}', -- e.g., {'financial', 'timeline', 'high-risk'}
    
    -- Review flags
    is_redundant BOOLEAN DEFAULT FALSE, -- Flagged for review as redundant
    is_verified BOOLEAN DEFAULT FALSE, -- Verified by a human reviewer
    
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- AUDIT LOGS
-- This table stores the full agent debate (Prosecutor/Skeptic/Judge)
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

-- Enable RLS
ALTER TABLE shared_intelligence_vault ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Policies (Shared Intelligence Vault)
DROP POLICY IF EXISTS "Users can view their own case intelligence" ON shared_intelligence_vault;
CREATE POLICY "Users can view their own case intelligence" 
    ON shared_intelligence_vault FOR SELECT 
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own case intelligence" ON shared_intelligence_vault;
CREATE POLICY "Users can insert their own case intelligence" 
    ON shared_intelligence_vault FOR INSERT 
    WITH CHECK (auth.uid() = user_id OR (auth.role() = 'service_role'));

-- Policies (Audit Logs)
DROP POLICY IF EXISTS "Users can view their own audit logs" ON audit_logs;
CREATE POLICY "Users can view their own audit logs"
    ON audit_logs FOR SELECT
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own audit logs" ON audit_logs;
CREATE POLICY "Users can insert their own audit logs"
    ON audit_logs FOR INSERT
    WITH CHECK (auth.uid() = user_id OR (auth.role() = 'service_role'));

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_shared_intel_case_id ON shared_intelligence_vault(case_id);
CREATE INDEX IF NOT EXISTS idx_shared_intel_tags ON shared_intelligence_vault USING GIN(tags);
