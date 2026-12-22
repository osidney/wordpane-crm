CREATE TABLE native_push (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  session_id text NOT NULL REFERENCES "session"(id) ON DELETE CASCADE,
  member_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  project_id text NOT NULL,
  platform text NOT NULL CHECK (platform IN ('ios','android')),
  fingerprint text NOT NULL,
  encrypted_token text NOT NULL,
  updated_at timestamp NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, session_id),
  UNIQUE (organization_id, project_id, fingerprint)
);
