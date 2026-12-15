CREATE TABLE agent_incident (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 turn_id text NOT NULL,
 conversation_id text NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
 agent text NOT NULL,
 channel text NOT NULL,
 risk text NOT NULL CHECK(risk IN ('alto','médio','baixo')),
 state text NOT NULL,
 responsible text REFERENCES "user"(id) ON DELETE SET NULL,
 automatic boolean NOT NULL,
 paused boolean NOT NULL DEFAULT false,
 content jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 alerted_at timestamptz,
 seen_by text[] NOT NULL DEFAULT '{}',
 resolved_at timestamptz,
 reviewer text REFERENCES "user"(id) ON DELETE SET NULL,
 resolution jsonb,
 PRIMARY KEY(organization_id,turn_id),
 FOREIGN KEY(organization_id,turn_id) REFERENCES agent_turn(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX agent_incident_pause ON agent_incident(organization_id,conversation_id) WHERE paused AND resolved_at IS NULL;
--> statement-breakpoint
CREATE INDEX agent_incident_recent ON agent_incident(organization_id,created_at DESC);
--> statement-breakpoint
ALTER TABLE agent_turn ADD COLUMN audit_sources jsonb;
