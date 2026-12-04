CREATE TABLE recurring_reminder_log (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  environment text NOT NULL,
  payment_id text NOT NULL,
  subscription_id text NOT NULL,
  phase text NOT NULL CHECK (phase IN ('before','after')),
  due_date text NOT NULL,
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, environment, payment_id, phase)
);
--> statement-breakpoint
CREATE INDEX recurring_reminder_history ON recurring_reminder_log (organization_id, created_at DESC);
--> statement-breakpoint
CREATE TABLE recurring_reminder_scan (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  phase text NOT NULL,
  due_date text NOT NULL,
  next_scan_at timestamptz NOT NULL,
  PRIMARY KEY (organization_id, phase)
);
