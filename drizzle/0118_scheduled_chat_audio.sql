ALTER TABLE scheduled_chat ADD COLUMN audio_digest text;
--> statement-breakpoint
CREATE TABLE scheduled_chat_audio (
  job_id text PRIMARY KEY REFERENCES scheduled_chat(id) ON DELETE CASCADE,
  data bytea NOT NULL CHECK (octet_length(data) BETWEEN 1 AND 16777216),
  mime_type text NOT NULL,
  file_name text NOT NULL,
  voice boolean NOT NULL
);
--> statement-breakpoint
CREATE FUNCTION crm_release_scheduled_audio() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM scheduled_chat_audio WHERE job_id = NEW.id;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER scheduled_chat_release_audio
AFTER UPDATE OF status ON scheduled_chat
FOR EACH ROW
WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.audio_digest IS NOT NULL
      AND NEW.status NOT IN ('pending', 'sending'))
EXECUTE FUNCTION crm_release_scheduled_audio();
