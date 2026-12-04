CREATE TABLE proposal_issuer (
  organization_id text PRIMARY KEY REFERENCES organization(id) ON DELETE CASCADE,
  company_name text NOT NULL,
  cnpj text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT ''
);
