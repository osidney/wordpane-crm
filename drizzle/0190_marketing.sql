CREATE TABLE marketing_account (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 provider text NOT NULL CHECK(provider in ('google','meta')), account_id text NOT NULL,
 name text NOT NULL, currency text NOT NULL, timezone text NOT NULL, enabled boolean NOT NULL DEFAULT true,
 synced_at timestamptz, sync_error text, PRIMARY KEY(organization_id,provider,account_id)
);
--> statement-breakpoint
CREATE TABLE marketing_daily (
 organization_id text NOT NULL, provider text NOT NULL, account_id text NOT NULL, day date NOT NULL,
 campaign_id text NOT NULL, campaign_name text NOT NULL, ad_id text NOT NULL DEFAULT '', ad_name text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT '', spend numeric(22,6) NOT NULL, impressions bigint NOT NULL, clicks bigint NOT NULL,
 creative_url text, preview_url text,
 PRIMARY KEY(organization_id,provider,account_id,day,campaign_id,ad_id),
 FOREIGN KEY(organization_id,provider,account_id) REFERENCES marketing_account ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX marketing_days ON marketing_daily(organization_id,day);
--> statement-breakpoint
CREATE TABLE marketing_authorization(
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 provider text NOT NULL, credentials jsonb, owner_id text, state text, expires_at timestamptz,
 PRIMARY KEY (organization_id,provider)
);
--> statement-breakpoint
CREATE TABLE marketing_access(
 organization_id text NOT NULL,provider text NOT NULL,account_id text NOT NULL,
 credentials jsonb NOT NULL,manager_id text, next_sync timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,provider,account_id),
 FOREIGN KEY(organization_id,provider,account_id) REFERENCES marketing_account ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE marketing_report (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now(), period text, currency text NOT NULL,
 snapshot jsonb NOT NULL, share_digest text UNIQUE, expires_at timestamptz,
 UNIQUE(organization_id,currency,period)
);
--> statement-breakpoint
CREATE INDEX marketing_report_archive ON marketing_report(organization_id,created_at DESC);
--> statement-breakpoint
CREATE TABLE marketing_schedule (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 currency text NOT NULL, PRIMARY KEY(organization_id,currency)
);
