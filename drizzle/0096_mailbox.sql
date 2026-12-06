CREATE TABLE crm_mailbox (
 id text PRIMARY KEY, organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 email text NOT NULL, name text NOT NULL, credentials jsonb NOT NULL, signature text NOT NULL DEFAULT '',
 history_days integer NOT NULL, active boolean NOT NULL DEFAULT true,
 next_sync timestamptz NOT NULL DEFAULT now(), sync_lease text, synced_at timestamptz, sync_error text,
 cursors jsonb NOT NULL DEFAULT '{}', UNIQUE (organization_id,email)
);
--> statement-breakpoint
CREATE TABLE crm_mailbox_member (
 mailbox_id text REFERENCES crm_mailbox(id) ON DELETE CASCADE,
 member_id text REFERENCES member(id) ON DELETE CASCADE,
 can_send boolean NOT NULL DEFAULT false, PRIMARY KEY(mailbox_id,member_id)
);
--> statement-breakpoint
CREATE TABLE crm_mail_thread (
 id text PRIMARY KEY, mailbox_id text NOT NULL REFERENCES crm_mailbox(id) ON DELETE CASCADE,
 subject text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(),
 unread boolean NOT NULL DEFAULT true, archived boolean NOT NULL DEFAULT false,
 assignee_id text REFERENCES member(id) ON DELETE SET NULL,
 contact_id text REFERENCES contact(id) ON DELETE SET NULL,
 lead_id text REFERENCES lead(id) ON DELETE SET NULL,
 prospect_id uuid REFERENCES prospect_company(id) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE INDEX crm_mail_thread_queue ON crm_mail_thread(mailbox_id,archived,updated_at DESC,id);
--> statement-breakpoint
CREATE TABLE crm_mail_message (
 id text PRIMARY KEY, thread_id text NOT NULL REFERENCES crm_mail_thread(id) ON DELETE CASCADE,
 mailbox_id text NOT NULL REFERENCES crm_mailbox(id) ON DELETE CASCADE,
 internet_id text, sender text NOT NULL, subject text NOT NULL, body text NOT NULL,
 recipients jsonb NOT NULL, attachments jsonb NOT NULL DEFAULT '[]', refs text[] NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT now(), outgoing boolean NOT NULL DEFAULT false,
 state text NOT NULL DEFAULT 'received', due_at timestamptz, claimed_at timestamptz,
 creator_id text REFERENCES "user"(id) ON DELETE SET NULL, error text,
 UNIQUE(mailbox_id,internet_id),
 CHECK(state IN ('received','draft','queued','sending','sent','failed','uncertain','cancelled'))
);
--> statement-breakpoint
CREATE INDEX crm_mail_message_thread ON crm_mail_message(thread_id,created_at);
--> statement-breakpoint
CREATE INDEX crm_mail_message_due ON crm_mail_message(due_at) WHERE state IN ('queued','sending');
--> statement-breakpoint
CREATE TABLE crm_mail_note (
 id text PRIMARY KEY, thread_id text NOT NULL REFERENCES crm_mail_thread(id) ON DELETE CASCADE,
 author_id text REFERENCES "user"(id) ON DELETE SET NULL,
 body text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE crm_mail_booking (
 thread_id text NOT NULL REFERENCES crm_mail_thread(id) ON DELETE CASCADE,
 booking_id text NOT NULL REFERENCES booking(id) ON DELETE CASCADE,
 PRIMARY KEY(thread_id,booking_id)
);
