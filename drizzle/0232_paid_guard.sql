CREATE TABLE marketing_paid_guard (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 owner_id text NOT NULL,
 provider text NOT NULL CHECK(provider IN ('meta','google','tiktok','x')),
 account_id text NOT NULL,
 manager_id text NOT NULL,
 campaign_id text NOT NULL,
 campaign_name text NOT NULL,
 currency text NOT NULL,
 timezone text NOT NULL,
 threshold_cents bigint NOT NULL CHECK(threshold_cents BETWEEN 1 AND 10000000000),
 observed numeric(22,6),
 state text NOT NULL DEFAULT 'armed' CHECK(state IN ('armed','cancelled','expired','sending','accepted','review')),
 detail text NOT NULL DEFAULT 'Aguardando nova sincronização.',
 approved_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now() + interval '30 days',
 checked_at timestamptz,
 changed_at timestamptz NOT NULL DEFAULT now(),
 cancelled_by text,
 PRIMARY KEY(organization_id,id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX marketing_guard_target ON marketing_paid_guard(organization_id,provider,account_id,campaign_id) WHERE state IN ('armed','sending');
--> statement-breakpoint
CREATE INDEX marketing_guard_due ON marketing_paid_guard(checked_at NULLS FIRST) WHERE state='armed';
--> statement-breakpoint
CREATE TABLE marketing_campaign_change (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 id uuid NOT NULL,
 owner_id text NOT NULL,
 provider text NOT NULL, account_id text NOT NULL,
 campaign_id text NOT NULL, campaign_name text NOT NULL,
 currency text NOT NULL, operation text NOT NULL CHECK(operation IN ('daily','active','paused')),
 amount bigint, outcome text NOT NULL DEFAULT 'review' CHECK(outcome IN ('review','accepted')),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,id)
);
--> statement-breakpoint
CREATE INDEX marketing_change_recent ON marketing_campaign_change(organization_id,created_at DESC);
