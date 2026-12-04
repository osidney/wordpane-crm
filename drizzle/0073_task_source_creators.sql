ALTER TABLE booking ADD COLUMN creator_user_id text REFERENCES "user"(id) ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE asaas_charge ADD COLUMN creator_user_id text REFERENCES "user"(id) ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE scheduled_chat ADD COLUMN creator_user_id text REFERENCES "user"(id) ON DELETE SET NULL;
