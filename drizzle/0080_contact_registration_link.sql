CREATE TABLE contact_registration_link (
  organization_id text NOT NULL REFERENCES organization ON DELETE CASCADE,
  contact_id text NOT NULL REFERENCES contact ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (organization_id,contact_id)
);
