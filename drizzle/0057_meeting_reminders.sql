ALTER TABLE calendar_settings ADD COLUMN reminder_minutes integer[] NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE booking ADD COLUMN reminder_email jsonb, ADD COLUMN attendance text, ADD COLUMN calendar_delete_due timestamp;
--> statement-breakpoint
CREATE TABLE meeting_reminder_delivery (
  booking_id text NOT NULL REFERENCES booking(id) ON DELETE CASCADE,
  scheduled_at timestamp NOT NULL, minutes integer NOT NULL, status text NOT NULL DEFAULT 'sending',
  PRIMARY KEY(booking_id, scheduled_at, minutes)
);
--> statement-breakpoint
CREATE INDEX booking_calendar_delete_due ON booking(calendar_delete_due) WHERE calendar_delete_due IS NOT NULL;
