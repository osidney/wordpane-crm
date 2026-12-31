-- O Inter fica desativado até a instalação explícita do módulo.
CREATE TABLE inter_connection (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 environment text NOT NULL CHECK(environment IN ('sandbox','production')),
 credentials_cipher text NOT NULL, credentials_iv text NOT NULL, credentials_tag text NOT NULL,
 account_end text, cert_expires_at timestamptz NOT NULL,
 webhook_digest text NOT NULL UNIQUE, webhook_status text NOT NULL DEFAULT 'unknown',
 active boolean NOT NULL DEFAULT true, updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (organization_id, environment)
);
--> statement-breakpoint
CREATE UNIQUE INDEX inter_active ON inter_connection (organization_id) WHERE active;
--> statement-breakpoint
CREATE TABLE inter_charge (
 id text PRIMARY KEY, organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 environment text NOT NULL CHECK(environment IN ('sandbox','production')),
 simulated boolean NOT NULL DEFAULT false CHECK (NOT simulated OR environment='sandbox'),
 contact_id text NOT NULL REFERENCES contact(id) ON DELETE RESTRICT,
 reference text NOT NULL, provider_id text, request_id uuid NOT NULL, signature text NOT NULL,
 payer_name text NOT NULL, document_hash text NOT NULL, payer jsonb NOT NULL,
 description text NOT NULL, amount_cents integer NOT NULL CHECK (amount_cents >= 250), due_date date NOT NULL,
 state text NOT NULL DEFAULT 'issuing' CHECK (state IN ('issuing','open','paid','expired','cancelled','review','failed')),
 method text CHECK (method IN ('pix','boleto')), paid_at timestamptz, paid_on date, verified_at timestamptz, payment_codes jsonb, has_pix boolean NOT NULL DEFAULT false,
 issue text, attempts integer NOT NULL DEFAULT 0, next_check timestamptz, last_check timestamptz,
 created_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (organization_id, request_id), UNIQUE (organization_id, environment, reference),
 UNIQUE (organization_id, environment, provider_id),
 CHECK ((state='paid')=(paid_at IS NOT NULL)), CHECK (NOT simulated OR state<>'paid')
);
--> statement-breakpoint
CREATE INDEX inter_charge_list ON inter_charge (organization_id, environment, created_at DESC);
--> statement-breakpoint
CREATE INDEX inter_charge_queue ON inter_charge (organization_id, next_check) WHERE next_check IS NOT NULL;
--> statement-breakpoint
CREATE INDEX inter_charge_contact ON inter_charge (organization_id,contact_id);
