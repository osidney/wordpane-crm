CREATE TABLE prospect_company (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id text NOT NULL REFERENCES organization ON DELETE CASCADE,
 name text NOT NULL, unit text, address text, city text, state text, website text, phone text, email text,
 category text, cnpj text, size text, profiles jsonb NOT NULL DEFAULT '[]', people jsonb NOT NULL DEFAULT '[]',
 evidence jsonb NOT NULL DEFAULT '[]', permissions jsonb NOT NULL DEFAULT '[]', edited_fields text[] NOT NULL DEFAULT '{}',
 status text NOT NULL DEFAULT 'new' CHECK(status IN ('new','qualified','discarded')), notes text,
 owner_id text REFERENCES member ON DELETE SET NULL, next_action text, next_due timestamptz,
 contact_id text REFERENCES contact ON DELETE SET NULL, lead_id text REFERENCES lead ON DELETE SET NULL,
 converted_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(organization_id,id)
);
--> statement-breakpoint
CREATE INDEX prospect_company_list ON prospect_company(organization_id,status,updated_at DESC,id);
--> statement-breakpoint
CREATE INDEX prospect_company_contact ON prospect_company(organization_id,contact_id);
--> statement-breakpoint
CREATE TABLE prospect_company_identity (
 organization_id text NOT NULL, identity_key text NOT NULL, company_id uuid NOT NULL,
 PRIMARY KEY(organization_id,identity_key),
 FOREIGN KEY(organization_id,company_id) REFERENCES prospect_company(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE prospect_discovery (
 organization_id text NOT NULL REFERENCES organization ON DELETE CASCADE,
 search_id uuid NOT NULL REFERENCES prospect_search ON DELETE CASCADE, company_id uuid NOT NULL,
 service text NOT NULL, observations jsonb NOT NULL DEFAULT '[]', found_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,search_id,company_id),
 FOREIGN KEY(organization_id,company_id) REFERENCES prospect_company(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX prospect_discovery_company ON prospect_discovery(organization_id,company_id);
--> statement-breakpoint
CREATE UNIQUE INDEX prospect_company_offer ON prospect_company(organization_id,lead_id) WHERE lead_id IS NOT NULL;
