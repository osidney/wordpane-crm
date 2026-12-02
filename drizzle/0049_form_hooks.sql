CREATE TABLE form_hook (
  id text PRIMARY KEY, organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  name text NOT NULL, token_hash text NOT NULL UNIQUE, owner_id text REFERENCES member(id) ON DELETE SET NULL,
  mapping jsonb NOT NULL DEFAULT '{}',
  minutes integer NOT NULL CHECK(minutes BETWEEN 1 AND 10080), created_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE form_receipt (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  hook_id text NOT NULL REFERENCES form_hook(id) ON DELETE CASCADE,
  fingerprint text NOT NULL, created_at timestamp NOT NULL DEFAULT now(),
  PRIMARY KEY(hook_id,fingerprint)
);
