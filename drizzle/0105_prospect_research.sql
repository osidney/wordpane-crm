CREATE TABLE prospect_research_job (
  id uuid PRIMARY KEY,
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  company_id uuid NOT NULL,
  requested_by text REFERENCES member(id) ON DELETE SET NULL,
  request_id uuid NOT NULL,
  company_snapshot jsonb NOT NULL,
  service text NOT NULL,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'starting', 'running', 'summarizing', 'completed', 'inconclusive', 'failed')),
  max_charge_usd numeric NOT NULL CHECK (max_charge_usd > 0),
  cost_usd numeric CHECK (cost_usd >= 0),
  actor_run_id text,
  result_limit integer CHECK (result_limit > 0),
  lease uuid,
  next_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  started_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  brief jsonb,
  message text,
  FOREIGN KEY (organization_id,company_id) REFERENCES prospect_company(organization_id,id) ON DELETE CASCADE,
  UNIQUE (organization_id,request_id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX prospect_research_active ON prospect_research_job(organization_id,company_id)
  WHERE status IN ('queued', 'starting', 'running', 'summarizing');
--> statement-breakpoint
CREATE INDEX prospect_research_queue ON prospect_research_job(next_at)
  WHERE status IN ('queued', 'starting', 'running', 'summarizing');
--> statement-breakpoint
CREATE INDEX prospect_research_history ON prospect_research_job(organization_id,company_id,created_at DESC);
