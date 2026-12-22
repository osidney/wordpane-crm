CREATE TABLE fiscal_preferences (
 organization_id text PRIMARY KEY REFERENCES organization(id) ON DELETE CASCADE,
 config jsonb NOT NULL,
 sandbox_key jsonb,
 production_key jsonb
);
--> statement-breakpoint
CREATE TABLE fiscal_invoice (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 contact_id text NOT NULL REFERENCES contact(id) ON DELETE RESTRICT,
 contract_id text,
 payment_ref text NOT NULL,
 asaas_id text,
 amount integer NOT NULL CHECK(amount>0),
 title text NOT NULL,
 config jsonb NOT NULL,
 provider text NOT NULL CHECK(provider IN ('asaas','notaas')),
 environment text NOT NULL CHECK(environment IN ('production','sandbox')),
 remote_id text,
 state text NOT NULL DEFAULT 'review',
 reason text,
 number text,
 pdf text,
 xml text,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(organization_id,environment,payment_ref),
 UNIQUE(organization_id,environment,provider,remote_id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX fiscal_invoice_payment ON fiscal_invoice(organization_id,environment,asaas_id) WHERE asaas_id LIKE 'pay\_%';
--> statement-breakpoint
CREATE INDEX fiscal_invoice_portal ON fiscal_invoice(organization_id,contact_id,created_at DESC);
