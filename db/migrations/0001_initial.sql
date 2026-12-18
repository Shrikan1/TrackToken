-- TrackToken initial PostgreSQL migration, proposed v0.1.
-- Run on a development database first; requires PostgreSQL 13+.
BEGIN;

CREATE TABLE reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    public_slug TEXT NOT NULL UNIQUE
        CHECK (public_slug ~ '^[A-Za-z0-9_-]{22}$'),
    catalog_version TEXT NOT NULL CHECK (length(catalog_version) BETWEEN 1 AND 100),
    engine_version TEXT NOT NULL CHECK (length(engine_version) BETWEEN 1 AND 100),
    schema_version INTEGER NOT NULL DEFAULT 1 CHECK (schema_version >= 1),
    workload_snapshot JSONB NOT NULL CHECK (jsonb_typeof(workload_snapshot) = 'array'),
    result_snapshot JSONB NOT NULL CHECK (jsonb_typeof(result_snapshot) = 'object'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (jsonb_array_length(workload_snapshot) BETWEEN 1 AND 10)
);

CREATE TABLE leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    report_id UUID NOT NULL REFERENCES reports(id) ON DELETE RESTRICT,
    email TEXT NOT NULL CHECK (length(email) BETWEEN 3 AND 254 AND email = lower(btrim(email))),
    company TEXT CHECK (length(company) BETWEEN 1 AND 120),
    role TEXT CHECK (length(role) BETWEEN 1 AND 120),
    spend_band TEXT CHECK (spend_band IN ('under_50','50_to_999','1000_to_4999','5000_to_19999','20000_plus')),
    intent TEXT NOT NULL CHECK (intent IN ('save_report','request_call','price_alert')),
    consent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    email_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (email_status IN ('pending','sending','accepted','failed','unknown')),
    email_provider_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (report_id, email, intent)
);

-- Unique constraint already supplies the report_id-leading index for lead lookups.
CREATE INDEX reports_created_at_idx ON reports(created_at);
CREATE INDEX leads_created_at_idx ON leads(created_at);
-- Useful for recovering stuck email attempts / explicit retry processing.
CREATE INDEX leads_email_pending_idx ON leads(updated_at)
    WHERE email_status IN ('pending','sending','failed','unknown');

COMMIT;
