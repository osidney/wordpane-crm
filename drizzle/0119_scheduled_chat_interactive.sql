ALTER TABLE scheduled_chat ADD COLUMN interactive jsonb;
--> statement-breakpoint
ALTER TABLE scheduled_chat ADD CONSTRAINT scheduled_chat_interactive_channel_check
  CHECK (interactive IS NULL OR (
    channel = 'whatsapp' AND conversation_id IS NOT NULL
    AND audio_digest IS NULL AND expected_uaz_instance IS NOT NULL AND expected_phone IS NOT NULL
  ));
