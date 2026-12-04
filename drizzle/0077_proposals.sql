CREATE TABLE proposal_product (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  unit_cents integer NOT NULL CHECK (unit_cents >= 0),
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX proposal_product_catalog ON proposal_product(organization_id,name) WHERE archived_at IS NULL;
--> statement-breakpoint
CREATE TABLE crm_proposal (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  contact_id text NOT NULL REFERENCES contact(id) ON DELETE RESTRICT,
  created_by text REFERENCES "user"(id) ON DELETE SET NULL,
  title text NOT NULL,
  total_cents integer NOT NULL CHECK (total_cents > 0),
  billing_type text NOT NULL CHECK (billing_type IN ('PIX','BOLETO','CREDIT_CARD')),
  due_date date NOT NULL,
  valid_until date NOT NULL CHECK (valid_until <= due_date),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','accepted')),
  token_hash text UNIQUE,
  content jsonb NOT NULL,
  payer_snapshot jsonb NOT NULL,
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX crm_proposal_contact ON crm_proposal(organization_id, contact_id, updated_at DESC);
--> statement-breakpoint
CREATE INDEX crm_proposal_recent ON crm_proposal(organization_id, updated_at DESC);
