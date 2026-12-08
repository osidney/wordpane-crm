ALTER TABLE clientfence_connection ADD COLUMN auto_ticket_delay_minutes integer
  CHECK (auto_ticket_delay_minutes BETWEEN 5 AND 10080);
ALTER TABLE clientfence_connection ADD COLUMN auto_ticket_since timestamp;
--> statement-breakpoint
CREATE TABLE clientfence_ticket_request (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  conversation_id text NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
  source_message_id text NOT NULL,
  base_url text NOT NULL,
  state text NOT NULL CHECK (state IN ('processing','created','review')),
  ticket_id integer,
  created_at timestamp NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,conversation_id,source_message_id,base_url)
);
CREATE INDEX clientfence_ticket_recent ON clientfence_ticket_request(organization_id,conversation_id,created_at);
