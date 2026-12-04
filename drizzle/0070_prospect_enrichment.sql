ALTER TABLE prospect_company ADD COLUMN whatsapp text;
--> statement-breakpoint
CREATE TABLE prospect_enrichment_job (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id text NOT NULL,
 company_id uuid NOT NULL,
 request_id uuid NOT NULL,
 request_hash text NOT NULL,
 requested_by text REFERENCES member(id) ON DELETE SET NULL,
 fields text[] NOT NULL, sources text[] NOT NULL, budget_usd numeric(9,2) NOT NULL CHECK (budget_usd > 0),
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','review','completed','failed','inconclusive')),
 error text, created_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz,
 FOREIGN KEY (organization_id,company_id) REFERENCES prospect_company(organization_id,id) ON DELETE CASCADE,
 UNIQUE (organization_id,request_id,company_id)
);
--> statement-breakpoint
CREATE INDEX prospect_enrichment_history ON prospect_enrichment_job(organization_id,company_id,created_at DESC);
--> statement-breakpoint
CREATE UNIQUE INDEX prospect_enrichment_one_active ON prospect_enrichment_job(organization_id,company_id)
 WHERE status IN ('queued','running');
--> statement-breakpoint
CREATE TABLE prospect_enrichment_suggestion (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), job_id uuid NOT NULL REFERENCES prospect_enrichment_job(id) ON DELETE CASCADE,
 field text NOT NULL, value jsonb NOT NULL, current_value jsonb, source text NOT NULL, source_url text NOT NULL,
 reason text NOT NULL, status text NOT NULL CHECK (status IN ('pending','applied','accepted','rejected')),
 reviewed_by text REFERENCES member(id) ON DELETE SET NULL, reviewed_at timestamptz
);
--> statement-breakpoint
CREATE INDEX prospect_enrichment_suggestion_job ON prospect_enrichment_suggestion(job_id);
--> statement-breakpoint
CREATE TABLE prospect_enrichment_source (
  id uuid PRIMARY KEY,
  job_id uuid NOT NULL REFERENCES prospect_enrichment_job(id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('maps','website','instagram','linkedin','facebook','youtube','tiktok')),
  max_charge_usd numeric(8,2) NOT NULL CHECK (max_charge_usd>0),
  actor text,
  actor_run_id text UNIQUE,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','starting','running','completed','failed','inconclusive')),
  attempts integer NOT NULL DEFAULT 0,
  lease uuid,
  next_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  cost_usd numeric(14,6),
  result_limit integer,
  candidates jsonb NOT NULL DEFAULT '[]',
  error text,
  UNIQUE(job_id,source)
);
--> statement-breakpoint
CREATE INDEX prospect_enrichment_source_due ON prospect_enrichment_source(next_at)
WHERE status IN ('queued','starting','running');
--> statement-breakpoint
ALTER TABLE prospect_enrichment_job ADD COLUMN finish_after timestamptz DEFAULT now() NOT NULL,
 ADD COLUMN finish_attempts integer DEFAULT 0 NOT NULL;
