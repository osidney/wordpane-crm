CREATE TABLE prospect_apify_config (
  organization_id text PRIMARY KEY REFERENCES organization(id) ON DELETE CASCADE,
  secret jsonb NOT NULL,
  max_results integer NOT NULL DEFAULT 25,
  max_charge_usd numeric(8,2) NOT NULL DEFAULT 0.50,
  monthly_budget_usd numeric(8,2) NOT NULL DEFAULT 20
);
--> statement-breakpoint
CREATE TABLE prospect_search (
  id uuid PRIMARY KEY,
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  owner_id text REFERENCES member(id) ON DELETE SET NULL,
  request_id uuid NOT NULL,
  parent_id uuid REFERENCES prospect_search(id) ON DELETE CASCADE,
  spec jsonb NOT NULL,
  cadence text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  next_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id,request_id)
);
--> statement-breakpoint
CREATE TABLE prospect_search_source (
  id uuid PRIMARY KEY,
  search_id uuid NOT NULL REFERENCES prospect_search(id) ON DELETE CASCADE,
  source text NOT NULL,
  actor_run_id text UNIQUE,
  actor text NOT NULL,
  status text NOT NULL DEFAULT 'queued',
  max_charge_usd numeric(8,2) NOT NULL,
  cost_usd numeric(14,6),
  found integer NOT NULL DEFAULT 0,
  attempts integer NOT NULL DEFAULT 0,
  error text,
  lease uuid,
  next_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  UNIQUE(search_id,source)
);
--> statement-breakpoint
CREATE INDEX prospect_source_due ON prospect_search_source(next_at) WHERE status IN ('queued','starting','running');
--> statement-breakpoint
CREATE INDEX prospect_search_org ON prospect_search(organization_id,created_at DESC);
