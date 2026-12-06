ALTER TABLE crm_mail_message ADD COLUMN html_body text, ADD COLUMN trashed_at timestamptz;
--> statement-breakpoint
-- Reimport the configured history once to populate HTML on previously synced messages.
UPDATE crm_mailbox SET cursors='{}', next_sync=now(), sync_lease=NULL
WHERE active AND cursors <> '{}'::jsonb;
