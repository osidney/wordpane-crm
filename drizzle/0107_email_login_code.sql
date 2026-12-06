ALTER TABLE smtp_settings ADD COLUMN pin_login_enabled boolean NOT NULL DEFAULT false;
--> statement-breakpoint
CREATE TABLE login_email_code (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  digest text NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  PRIMARY KEY (organization_id, user_id)
);
