CREATE TABLE prospect_radar_rule (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  service text NOT NULL,
  signal text NOT NULL CHECK (signal IN ('keywords','missing_site','advertiser','hiring','restaurant')),
  keywords text[] NOT NULL DEFAULT '{}',
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  UNIQUE (organization_id, id),
  CHECK (cardinality(keywords) <= 10 AND (signal <> 'keywords' OR cardinality(keywords) > 0))
);
--> statement-breakpoint
CREATE TABLE prospect_radar_signal (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL,
  rule_id uuid NOT NULL,
  company_id uuid NOT NULL,
  search_id uuid NOT NULL,
  service text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('request','opportunity')),
  score smallint NOT NULL CHECK (score BETWEEN 0 AND 100),
  source text NOT NULL,
  reason text NOT NULL,
  excerpt text NOT NULL,
  url text,
  detected_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','reviewed','dismissed')),
  reviewed_by text REFERENCES "user"(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  analysis jsonb,
  analysis_lease uuid,
  analysis_started_at timestamptz,
  FOREIGN KEY (organization_id, rule_id) REFERENCES prospect_radar_rule(organization_id, id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id, search_id, company_id) REFERENCES prospect_discovery(organization_id, search_id, company_id) ON DELETE CASCADE,
  UNIQUE (organization_id, rule_id, company_id)
);
--> statement-breakpoint
CREATE INDEX prospect_radar_inbox ON prospect_radar_signal (organization_id, status, score DESC, detected_at DESC);
--> statement-breakpoint
CREATE INDEX prospect_radar_discovery ON prospect_radar_signal (organization_id, search_id, company_id);
