ALTER TABLE conversation ADD COLUMN archived boolean NOT NULL DEFAULT false;
--> statement-breakpoint
CREATE FUNCTION reopen_incoming_conversation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.last_inbound_at IS NOT NULL AND (OLD.last_inbound_at IS NULL OR NEW.last_inbound_at >= OLD.last_inbound_at) THEN
    NEW.archived := false;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER reopen_incoming_conversation BEFORE UPDATE OF last_inbound_at ON conversation
FOR EACH ROW WHEN (OLD.archived) EXECUTE FUNCTION reopen_incoming_conversation();
--> statement-breakpoint
CREATE TABLE archived_email (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 mailbox text NOT NULL REFERENCES zernio_inbox_account(id) ON DELETE CASCADE,
 thread_id text NOT NULL, received_at timestamp NOT NULL, snapshot jsonb NOT NULL,
 PRIMARY KEY (mailbox, thread_id)
);
