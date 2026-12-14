CREATE TABLE IF NOT EXISTS agent_contact_memory (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  contact_id text NOT NULL REFERENCES contact(id) ON DELETE CASCADE,
  version uuid NOT NULL,
  content jsonb,
  approved_by text REFERENCES "user"(id) ON DELETE SET NULL,
  updated_at timestamp NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, contact_id)
);
