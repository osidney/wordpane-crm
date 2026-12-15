ALTER TABLE agent_turn ADD COLUMN sent_at timestamptz;
--> statement-breakpoint
UPDATE agent_turn SET sent_at=updated_at WHERE state='sent' AND sent_at IS NULL;
--> statement-breakpoint
CREATE INDEX agent_turn_sent ON agent_turn(organization_id,conversation_id,sent_at DESC) WHERE state='sent';
