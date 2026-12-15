CREATE TABLE agent_learning (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 turn_id text NOT NULL,
 agent text NOT NULL,
 revision integer NOT NULL,
 source text NOT NULL CHECK (source IN ('correction','question')),
 fingerprint text NOT NULL,
 content jsonb NOT NULL,
 author text REFERENCES "user"(id) ON DELETE SET NULL,
 state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','approved','rejected','reverted')),
 trail jsonb NOT NULL DEFAULT '[]'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,turn_id)
);
--> statement-breakpoint
CREATE INDEX agent_learning_queue ON agent_learning(organization_id,state,agent,fingerprint,created_at DESC);
