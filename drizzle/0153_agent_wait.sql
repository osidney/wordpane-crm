CREATE TABLE agent_wait (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  turn_id text NOT NULL,
  conversation_id text NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
  revision int NOT NULL,
  due_at timestamptz NOT NULL,
  followup text NOT NULL CHECK (char_length(followup) BETWEEN 1 AND 500),
  state text NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting','review','cancelled','done')),
  reason text NOT NULL DEFAULT 'Aguardando o prazo',
  actor text REFERENCES "user"(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  checked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, turn_id),
  FOREIGN KEY (organization_id, turn_id) REFERENCES agent_turn(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX agent_wait_queue ON agent_wait(checked_at, due_at) WHERE state IN ('waiting','review');
--> statement-breakpoint
CREATE INDEX agent_wait_org ON agent_wait(organization_id, state, due_at);
