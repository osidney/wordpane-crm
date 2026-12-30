CREATE TABLE email_marketing_settings (
  organization_id text PRIMARY KEY REFERENCES organization(id) ON DELETE CASCADE,
  sender text NOT NULL,
  from_email text NOT NULL,
  reply_to text NOT NULL DEFAULT '',
  daily_limit integer NOT NULL CHECK (daily_limit BETWEEN 1 AND 100000),
  interval_days integer NOT NULL CHECK (interval_days BETWEEN 0 AND 365),
  enabled boolean NOT NULL DEFAULT false,
  callback_hash text UNIQUE,
  transport jsonb,
  selector text NOT NULL DEFAULT 'default',
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE email_marketing_templates (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  name text NOT NULL, kind text NOT NULL CHECK (kind IN ('block','template')),
  blocks jsonb NOT NULL, created_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX email_templates_org ON email_marketing_templates (organization_id,created_at DESC);
--> statement-breakpoint
CREATE TABLE email_marketing_campaigns (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  actor_id text NOT NULL, name text NOT NULL, spec jsonb NOT NULL,
  state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','scheduled','running','testing','review','paused','completed','journey')),
  revision integer NOT NULL DEFAULT 1, previous_state text, journey_id text,
  scheduled_at timestamptz, decision_at timestamptz, winner integer CHECK (winner BETWEEN 0 AND 2),
  sender jsonb, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id,id), UNIQUE (organization_id,journey_id)
);
--> statement-breakpoint
CREATE INDEX email_campaigns_org ON email_marketing_campaigns(organization_id,updated_at DESC);
--> statement-breakpoint
CREATE TABLE email_marketing_jobs (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  organization_id text NOT NULL, campaign_id text NOT NULL,
  contact_id text NOT NULL REFERENCES contact(id) ON DELETE CASCADE,
  email text NOT NULL, name text NOT NULL,
  token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  variant integer NOT NULL CHECK(variant BETWEEN 0 AND 2), sample boolean NOT NULL DEFAULT false,
  journey_key text,
  state text NOT NULL CHECK(state IN ('pending','held','sending','sent','skipped','failed','bounce','complaint','unknown')),
  detail text, created_at timestamptz NOT NULL DEFAULT now(), claimed_at timestamptz, sent_at timestamptz,
  delivered_at timestamptz, opened_at timestamptz, clicked_at timestamptz, unsubscribed_at timestamptz,
  FOREIGN KEY (organization_id,campaign_id) REFERENCES email_marketing_campaigns(organization_id,id) ON DELETE CASCADE,
  UNIQUE(organization_id,id), UNIQUE(organization_id,journey_key)
);
--> statement-breakpoint
CREATE UNIQUE INDEX email_once_per_address ON email_marketing_jobs(organization_id,campaign_id,email) WHERE journey_key IS NULL;
--> statement-breakpoint
CREATE INDEX email_jobs_queue ON email_marketing_jobs(organization_id,campaign_id,state,created_at);
--> statement-breakpoint
CREATE INDEX email_jobs_cap ON email_marketing_jobs(organization_id,email,sent_at);
--> statement-breakpoint
CREATE INDEX email_jobs_contact ON email_marketing_jobs(organization_id,contact_id,created_at DESC);
--> statement-breakpoint
CREATE TABLE email_marketing_clicks (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id text NOT NULL, job_id text NOT NULL, url text NOT NULL,
  clicked_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id,job_id) REFERENCES email_marketing_jobs(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX email_clicks_jobs ON email_marketing_clicks(organization_id,job_id,clicked_at DESC);
