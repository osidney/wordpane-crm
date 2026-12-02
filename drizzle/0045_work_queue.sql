ALTER TABLE conversation ADD COLUMN assignee_id text REFERENCES member(id) ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE lead ADD COLUMN next_action text,
  ADD COLUMN next_due timestamp,
  ADD COLUMN next_owner text REFERENCES member(id) ON DELETE SET NULL,
  ADD COLUMN next_version integer NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE INDEX lead_org_due ON lead (organization_id,next_due);
--> statement-breakpoint
CREATE TABLE email_assignment (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  mailbox text NOT NULL REFERENCES zernio_inbox_account(id) ON DELETE CASCADE,
  thread_id text NOT NULL,
  assignee_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  PRIMARY KEY (mailbox,thread_id)
);
