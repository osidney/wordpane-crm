-- O emissor de serviço já existe desde 0184. Preserva configurações e referências anteriores.
ALTER TABLE fiscal_invoice
  DROP CONSTRAINT fiscal_invoice_provider_check,
  ADD CONSTRAINT fiscal_invoice_provider_check CHECK (provider IN ('asaas','notaas','nacional')),
  ADD COLUMN competence date,
  ADD COLUMN dps_id text,
  ADD COLUMN operation_started_at timestamptz,
  ADD COLUMN issuer_test text,
  ADD COLUMN replaces_id uuid,
  ADD COLUMN replacement_reason text,
  ADD COLUMN request_cipher text,
  ADD COLUMN request_iv text,
  ADD COLUMN request_tag text,
  ADD COLUMN document_cipher text,
  ADD COLUMN document_iv text,
  ADD COLUMN document_tag text,
  ADD CONSTRAINT fiscal_invoice_org_id UNIQUE (organization_id,id),
  ADD CONSTRAINT fiscal_invoice_original FOREIGN KEY (organization_id,replaces_id)
    REFERENCES fiscal_invoice(organization_id,id),
  ADD CONSTRAINT fiscal_invoice_dps UNIQUE (organization_id,environment,dps_id);
--> statement-breakpoint
CREATE UNIQUE INDEX fiscal_replacement ON fiscal_invoice(organization_id,replaces_id)
  WHERE replaces_id IS NOT NULL AND state NOT IN ('cancelled','discarded');
--> statement-breakpoint
CREATE TABLE fiscal_signer (
 organization_id text PRIMARY KEY REFERENCES organization(id) ON DELETE CASCADE,
 cnpj text NOT NULL, fingerprint text NOT NULL, expires_at timestamptz NOT NULL,
 credential_cipher text NOT NULL, credential_iv text NOT NULL, credential_tag text NOT NULL,
 tested text
);
--> statement-breakpoint
CREATE TABLE fiscal_dps_counter (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 environment text NOT NULL CHECK (environment IN ('sandbox','production')),
 cnpj text NOT NULL, series text NOT NULL, next_number bigint NOT NULL CHECK(next_number>0),
 PRIMARY KEY(organization_id,environment,cnpj,series)
);
--> statement-breakpoint
CREATE TABLE fiscal_audit (
 id bigserial PRIMARY KEY, organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 invoice_id uuid, actor text NOT NULL, action text NOT NULL, environment text, state text,
 created_at timestamp NOT NULL DEFAULT now(),
 FOREIGN KEY (organization_id,invoice_id) REFERENCES fiscal_invoice(organization_id,id)
);
--> statement-breakpoint
CREATE INDEX fiscal_audit_by_invoice ON fiscal_audit(organization_id, invoice_id, created_at DESC);

--> statement-breakpoint
ALTER TABLE fiscal_preferences ADD COLUMN automatic_since timestamptz;
--> statement-breakpoint
ALTER TABLE commerce_bill ADD COLUMN first_paid_at timestamptz;
