CREATE TABLE agent_lab_run (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  revision integer NOT NULL CHECK (revision >= 0),
  draft boolean NOT NULL,
  actor text REFERENCES "user"(id) ON DELETE SET NULL,
  content jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, id)
);
--> statement-breakpoint
CREATE INDEX agent_lab_run_recent ON agent_lab_run(organization_id, created_at DESC, id DESC);
