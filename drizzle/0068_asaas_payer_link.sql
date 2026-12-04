CREATE TABLE asaas_payer_link (
 organization_id text NOT NULL REFERENCES organization ON DELETE CASCADE,
 environment text NOT NULL CHECK (environment IN ('production','sandbox')),
 customer_id text NOT NULL,
 payer_name text,
 fetched_at timestamptz,
 contact_id text REFERENCES contact ON DELETE SET NULL,
 linked boolean NOT NULL DEFAULT false,
 PRIMARY KEY (organization_id, environment, customer_id)
);
--> statement-breakpoint
ALTER TABLE scheduled_chat ADD COLUMN expected_phone text, ADD COLUMN expected_uaz_instance text, ADD COLUMN expected_meta_phone_number_id text;
