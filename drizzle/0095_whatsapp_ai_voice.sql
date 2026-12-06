CREATE TABLE ai_voice_settings (
  organization_id text PRIMARY KEY REFERENCES organization(id) ON DELETE CASCADE,
  api_key jsonb NOT NULL,
  settings jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE message ADD COLUMN ai_voice_reply_key text;
CREATE UNIQUE INDEX message_voice_reply_key_idx
  ON message(organization_id, ai_voice_reply_key) WHERE ai_voice_reply_key IS NOT NULL;
