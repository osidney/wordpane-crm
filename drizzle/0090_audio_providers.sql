CREATE TABLE audio_note_credential (
 organization_id text NOT NULL REFERENCES organization ON DELETE CASCADE,
 provider text NOT NULL CHECK (provider IN ('openai','openrouter')),
 token_cipher text NOT NULL, token_iv text NOT NULL, token_tag text NOT NULL, token_last4 text NOT NULL,
 PRIMARY KEY (organization_id, provider)
);
--> statement-breakpoint
ALTER TABLE audio_note_settings
 ADD COLUMN speech_provider text NOT NULL DEFAULT 'openrouter' CHECK (speech_provider IN ('openai','openrouter')),
 ADD COLUMN summary_provider text NOT NULL DEFAULT 'openrouter' CHECK (summary_provider IN ('openai','openrouter'));
--> statement-breakpoint
ALTER TABLE audio_note
 ADD COLUMN speech_provider text NOT NULL DEFAULT 'openrouter' CHECK (speech_provider IN ('openai','openrouter')),
 ADD COLUMN summary_provider text NOT NULL DEFAULT 'openrouter' CHECK (summary_provider IN ('openai','openrouter'));
--> statement-breakpoint
CREATE OR REPLACE FUNCTION enqueue_audio_note() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO audio_note (message_id,organization_id,conversation_id,show_transcript,show_summary,speech_model,summary_model,speech_provider,summary_provider)
 SELECT NEW.id,s.organization_id,NEW.conversation_id,s.transcript,s.summary,s.speech_model,s.summary_model,s.speech_provider,s.summary_provider
 FROM audio_note_settings s JOIN conversation c ON c.id=NEW.conversation_id AND c.organization_id=s.organization_id
 JOIN media_asset a ON a.id=NEW.media_asset_id AND a.organization_id=s.organization_id AND a.kind='audio'
 WHERE s.organization_id=NEW.organization_id AND (s.transcript OR s.summary) AND NOT c.is_test
 ON CONFLICT (message_id) DO NOTHING;
 RETURN NEW;
END;
$$;
