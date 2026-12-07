ALTER TABLE "crm_mail_message" ADD COLUMN "unread" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
UPDATE crm_mail_message m SET unread = true
FROM crm_mail_thread t
JOIN LATERAL (
  SELECT received.id
  FROM crm_mail_message received
  WHERE received.thread_id = t.id AND received.mailbox_id = t.mailbox_id
    AND received.state NOT IN ('draft', 'queued', 'cancelled') AND received.trashed_at IS NULL
  ORDER BY received.outgoing, received.created_at DESC, received.id DESC
  LIMIT 1
) latest ON true
WHERE t.unread AND m.id = latest.id;
--> statement-breakpoint
CREATE INDEX "crm_mail_message_unread" ON "crm_mail_message" ("thread_id")
WHERE "unread" AND "trashed_at" IS NULL;
