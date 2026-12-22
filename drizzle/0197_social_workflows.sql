ALTER TABLE marketing_social_post ADD COLUMN targets jsonb NOT NULL DEFAULT '[]', ADD COLUMN client_revision uuid, ADD COLUMN client_contact_id text, ADD COLUMN client_note text, ADD COLUMN client_member_id text, ADD COLUMN client_at timestamptz, ADD COLUMN client_destinations jsonb NOT NULL DEFAULT '[]';
--> statement-breakpoint
CREATE INDEX social_portal ON marketing_social_post(organization_id,client_contact_id,created_at DESC) WHERE client_contact_id IS NOT NULL;
--> statement-breakpoint
CREATE TABLE marketing_social_brand(organization_id text PRIMARY KEY REFERENCES organization(id) ON DELETE CASCADE, settings jsonb NOT NULL DEFAULT '{}', secret jsonb);
--> statement-breakpoint
CREATE TABLE marketing_social_asset(id text PRIMARY KEY, organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE, name text NOT NULL, url text NOT NULL, kind text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
--> statement-breakpoint
CREATE INDEX marketing_social_asset_org ON marketing_social_asset(organization_id,created_at DESC);
--> statement-breakpoint
CREATE TABLE marketing_social_permission(organization_id text PRIMARY KEY REFERENCES organization(id) ON DELETE CASCADE, enabled boolean NOT NULL, changed_by text NOT NULL, changed_at timestamptz NOT NULL DEFAULT now());
--> statement-breakpoint
CREATE TABLE marketing_social_job(
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 id uuid NOT NULL DEFAULT gen_random_uuid(), key_id text NOT NULL, owner_id text NOT NULL,
 simulation boolean NOT NULL, mode text NOT NULL CHECK(mode IN ('supervised','automatic')),
 brief text NOT NULL, accounts jsonb NOT NULL, with_image boolean NOT NULL,
 scheduled timestamptz NOT NULL, run_at timestamptz NOT NULL,
 status text NOT NULL DEFAULT 'waiting', claimed_at timestamptz, post_id uuid,
 PRIMARY KEY(organization_id,id));
--> statement-breakpoint
CREATE INDEX social_jobs_pending ON marketing_social_job(run_at) WHERE status='waiting';
