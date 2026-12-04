CREATE TABLE audio_note_settings (
 organization_id text PRIMARY KEY REFERENCES organization ON DELETE CASCADE,
 transcript boolean NOT NULL, summary boolean NOT NULL, speech_model text NOT NULL, summary_model text NOT NULL
);
--> statement-breakpoint
CREATE TABLE audio_note (
 message_id text PRIMARY KEY REFERENCES message ON DELETE CASCADE,
 organization_id text NOT NULL REFERENCES organization ON DELETE CASCADE,
 conversation_id text NOT NULL REFERENCES conversation ON DELETE CASCADE,
 show_transcript boolean NOT NULL, show_summary boolean NOT NULL, speech_model text NOT NULL, summary_model text NOT NULL,
 transcript text, summary text, state text NOT NULL DEFAULT 'pending', attempts integer NOT NULL DEFAULT 0,
 retry_at timestamptz NOT NULL DEFAULT now(), lease text, error text
);
--> statement-breakpoint
CREATE INDEX audio_note_due ON audio_note(retry_at) WHERE state='pending';
--> statement-breakpoint
CREATE INDEX audio_note_thread ON audio_note(organization_id,conversation_id);
--> statement-breakpoint
CREATE FUNCTION enqueue_audio_note() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO audio_note (message_id,organization_id,conversation_id,show_transcript,show_summary,speech_model,summary_model)
 SELECT NEW.id,s.organization_id,NEW.conversation_id,s.transcript,s.summary,s.speech_model,s.summary_model
 FROM audio_note_settings s JOIN conversation c ON c.id=NEW.conversation_id AND c.organization_id=s.organization_id
 JOIN media_asset a ON a.id=NEW.media_asset_id AND a.organization_id=s.organization_id AND a.kind='audio'
 WHERE s.organization_id=NEW.organization_id AND (s.transcript OR s.summary) AND NOT c.is_test
 ON CONFLICT (message_id) DO NOTHING;
 RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER enqueue_received_audio AFTER INSERT OR UPDATE OF media_asset_id ON message FOR EACH ROW
WHEN (NEW.direction='in' AND NEW.type <> 'revoked' AND NEW.media_asset_id IS NOT NULL) EXECUTE FUNCTION enqueue_audio_note();
