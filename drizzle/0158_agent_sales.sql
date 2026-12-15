CREATE TABLE agent_sales_review (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 lead_id text NOT NULL REFERENCES lead(id) ON DELETE CASCADE,
 conversation_id text NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
 slot text NOT NULL,
 message_id text REFERENCES message(id) ON DELETE CASCADE,
 value text NOT NULL,
 decision text NOT NULL CHECK(decision IN ('manual','accepted','rejected','draft')),
 content jsonb NOT NULL,
 reviewer text REFERENCES "user"(id) ON DELETE SET NULL,
 revision integer NOT NULL DEFAULT 1,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,lead_id,conversation_id,slot)
);
