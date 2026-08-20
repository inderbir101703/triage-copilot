CREATE TABLE IF NOT EXISTS triage_sessions (
  id BIGSERIAL PRIMARY KEY,
  symptoms TEXT[] NOT NULL,
  age_years NUMERIC,
  notes TEXT,
  safety_escalated BOOLEAN NOT NULL,
  safety_matched_rule TEXT,
  severity TEXT NOT NULL,
  llm_response TEXT,
  cache_hit BOOLEAN NOT NULL DEFAULT false,
  job_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);