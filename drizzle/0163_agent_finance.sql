CREATE TABLE agent_finance (
 organization_id text PRIMARY KEY REFERENCES organization(id) ON DELETE CASCADE,
 revision integer NOT NULL DEFAULT 1,
 settings jsonb NOT NULL,
 next_check timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE agent_finance_notice (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 period text NOT NULL,
 scope text NOT NULL,
 label text NOT NULL,
 threshold integer NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 seen_by text[] NOT NULL DEFAULT '{}',
 PRIMARY KEY (organization_id,id),
 UNIQUE(organization_id,period,scope,threshold)
);
