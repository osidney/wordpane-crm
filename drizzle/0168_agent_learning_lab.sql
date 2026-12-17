CREATE TABLE agent_learning_run (
 id uuid PRIMARY KEY,
 organization_id text NOT NULL,
 turn_id text NOT NULL,
 revision integer NOT NULL,
 fingerprint text NOT NULL,
 passed boolean NOT NULL,
 content jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY (organization_id,turn_id) REFERENCES agent_learning(organization_id,turn_id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX agent_learning_run_latest ON agent_learning_run(organization_id,turn_id,created_at DESC,id DESC);
