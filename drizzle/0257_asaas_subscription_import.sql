CREATE TABLE finance_import (
  id uuid PRIMARY KEY,
  organization_id text NOT NULL REFERENCES organization ON DELETE CASCADE,
  environment text NOT NULL CHECK (environment IN ('production','sandbox')),
  actor_id text REFERENCES "user" ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created integer NOT NULL CHECK (created >= 0),
  existing integer NOT NULL CHECK (existing >= 0),
  failed integer NOT NULL CHECK (failed >= 0)
);
--> statement-breakpoint
CREATE INDEX finance_import_history ON finance_import(organization_id, environment, created_at);
--> statement-breakpoint
ALTER TABLE finance_selection
  ADD COLUMN contact_id text REFERENCES contact ON DELETE SET NULL,
  ADD COLUMN customer_id text,
  ADD COLUMN batch_id uuid REFERENCES finance_import ON DELETE SET NULL,
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
