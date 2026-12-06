CREATE TABLE agency_account (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 140),
  brand text NOT NULL DEFAULT '',
  channels text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX agency_account_name ON agency_account(organization_id,lower(name));
--> statement-breakpoint
CREATE TABLE agency_contact (
  organization_id text NOT NULL,
  account_id uuid NOT NULL,
  contact_id text NOT NULL REFERENCES contact(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('main','approval','finance')),
  PRIMARY KEY (organization_id,account_id,contact_id),
  FOREIGN KEY (organization_id,account_id) REFERENCES agency_account(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX agency_contact_customer ON agency_contact(organization_id,contact_id,account_id);
--> statement-breakpoint
CREATE TABLE agency_project (
  organization_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 140),
  summary text NOT NULL DEFAULT '',
  due_date date,
  state text NOT NULL DEFAULT 'planned' CHECK (state IN ('planned','active','done','paused')),
  published boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,account_id) REFERENCES agency_account(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX agency_project_account ON agency_project(organization_id,account_id,created_at DESC);
--> statement-breakpoint
CREATE TABLE agency_delivery (
  organization_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 140),
  description text NOT NULL DEFAULT '',
  artifact_url text,
  due_date date,
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','review','approved','changes')),
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewer_contact_id text REFERENCES contact(id) ON DELETE SET NULL,
  review_note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,project_id) REFERENCES agency_project(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX agency_delivery_project ON agency_delivery(organization_id,project_id,created_at DESC);
--> statement-breakpoint
CREATE TABLE agency_contract (
  organization_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 140),
  scope text NOT NULL DEFAULT '',
  monthly_cents integer CHECK (monthly_cents > 0),
  starts_on date NOT NULL,
  renews_on date,
  state text NOT NULL DEFAULT 'active' CHECK (state IN ('active','ended')),
  proposal_id uuid REFERENCES crm_proposal(id) ON DELETE SET NULL,
  recurring_id uuid REFERENCES recurring_billing(id) ON DELETE SET NULL,
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,account_id) REFERENCES agency_account(organization_id,id) ON DELETE CASCADE,
  CHECK (renews_on IS NULL OR renews_on >= starts_on)
);
--> statement-breakpoint
CREATE INDEX agency_contract_renewal ON agency_contract(organization_id,renews_on)
  WHERE state='active' AND renews_on IS NOT NULL;
