CREATE TABLE marketing_social_post (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 id uuid NOT NULL,
 simulation boolean NOT NULL,
 owner_id text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 key_id text NOT NULL,
 document jsonb NOT NULL,
 state text NOT NULL DEFAULT 'draft',
 provider_id text,
 reviewed_at timestamptz,
 PRIMARY KEY (organization_id,id)
);
--> statement-breakpoint
CREATE INDEX marketing_social_archive ON marketing_social_post(organization_id,simulation,created_at DESC);
