CREATE TABLE billing_reminder_rule (
 organization_id text PRIMARY KEY REFERENCES organization(id) ON DELETE CASCADE,
 settings jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE billing_reminder_log (
 charge_id text NOT NULL REFERENCES asaas_charge(id) ON DELETE CASCADE,
 phase text NOT NULL, status text NOT NULL, created_at timestamp NOT NULL DEFAULT now(),
 PRIMARY KEY(charge_id,phase)
);
--> statement-breakpoint
CREATE INDEX asaas_charge_reminder_date ON asaas_charge(organization_id,due_date)
 WHERE delivery='sent' AND environment='production';
--> statement-breakpoint
ALTER TABLE message ADD COLUMN agent_trace jsonb;
