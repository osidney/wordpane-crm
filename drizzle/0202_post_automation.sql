ALTER TABLE instagram_automation ADD COLUMN social_post_id text;
--> statement-breakpoint
CREATE UNIQUE INDEX instagram_rule_social_post ON instagram_automation(organization_id,social_post_id)
  WHERE social_post_id IS NOT NULL;
--> statement-breakpoint
ALTER TABLE marketing_social_post ADD COLUMN instagram_status text, ADD COLUMN instagram_checked_at timestamptz;
--> statement-breakpoint
ALTER TABLE instagram_automation_event ADD COLUMN replay_eligible boolean NOT NULL DEFAULT false;
--> statement-breakpoint
CREATE INDEX instagram_rule_replay ON instagram_automation_event(organization_id,connection_key,post_id,received_at)
  WHERE kind='comment' AND state='observed' AND replay_eligible;
