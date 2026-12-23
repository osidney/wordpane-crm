CREATE TABLE autonomy_control (
 organization_id text PRIMARY KEY REFERENCES organization(id) ON DELETE CASCADE,
 paused boolean NOT NULL DEFAULT false, policies jsonb NOT NULL DEFAULT '{}',
 revision int NOT NULL DEFAULT 0, updated_by text, updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE autonomy_activity (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 area text NOT NULL, action text NOT NULL, agent text NOT NULL, channel text NOT NULL,
 reference text NOT NULL, status text NOT NULL, reason text NOT NULL, revision int NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz
);
--> statement-breakpoint
CREATE INDEX autonomy_usage ON autonomy_activity(organization_id,area,created_at DESC);
--> statement-breakpoint
CREATE INDEX autonomy_history ON autonomy_activity(organization_id,created_at DESC);
--> statement-breakpoint
CREATE UNIQUE INDEX autonomy_once ON autonomy_activity(organization_id,area,action,reference) WHERE status IN ('reserved','done','review');
