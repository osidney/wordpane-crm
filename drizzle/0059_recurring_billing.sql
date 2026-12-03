CREATE TABLE recurring_billing (
 id uuid PRIMARY KEY,
 organization_id text NOT NULL REFERENCES organization ON DELETE CASCADE,
 environment text NOT NULL,
 lead_id text NOT NULL,
 delivery_conversation text REFERENCES conversation ON DELETE SET NULL,
 client_name text NOT NULL,
 description text NOT NULL,
 terms_key text NOT NULL,
 provider_id text,
 state text NOT NULL DEFAULT 'requested',
 created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX recurring_billing_terms ON recurring_billing(organization_id,environment,terms_key) WHERE state IN ('requested','active');
