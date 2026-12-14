CREATE TABLE agent_team_version (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 revision int NOT NULL, actor text REFERENCES "user"(id) ON DELETE SET NULL,
 config jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (organization_id,revision)
);
--> statement-breakpoint
CREATE TABLE agent_turn (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 id text NOT NULL, revision int NOT NULL, conversation_id text NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
 message_id text NOT NULL REFERENCES message(id) ON DELETE CASCADE,
 agent text, label text, mode text NOT NULL, reason text NOT NULL, state text NOT NULL,
 stage text NOT NULL, channel text NOT NULL, result jsonb, cost numeric NOT NULL DEFAULT 0,
 actor text REFERENCES "user"(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,id), UNIQUE(organization_id,conversation_id,message_id)
);
--> statement-breakpoint
CREATE INDEX agent_turn_recent ON agent_turn(organization_id,created_at DESC);
--> statement-breakpoint
CREATE INDEX agent_turn_thread ON agent_turn(organization_id,conversation_id,created_at DESC);
