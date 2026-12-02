CREATE TABLE scheduled_chat (
  id text PRIMARY KEY, organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  conversation_id text REFERENCES conversation(id) ON DELETE CASCADE, mailbox text, thread text, parent text,
  recipient text NOT NULL, channel text NOT NULL, body text NOT NULL, due timestamp NOT NULL,
  status text NOT NULL DEFAULT 'pending', claimed timestamp, detail text,
  CHECK ((conversation_id IS NOT NULL) <> (mailbox IS NOT NULL AND thread IS NOT NULL AND parent IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX scheduled_chat_due ON scheduled_chat(status,due);
