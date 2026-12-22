CREATE TABLE pwa_push (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  session_id text NOT NULL REFERENCES "session"(id) ON DELETE CASCADE,
  member_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  public_key text NOT NULL,
  fingerprint text NOT NULL,
  encrypted_subscription text NOT NULL,
  updated_at timestamp NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, session_id),
  UNIQUE (organization_id, public_key, fingerprint)
);
