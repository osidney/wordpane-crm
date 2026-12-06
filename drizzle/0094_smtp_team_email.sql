CREATE TABLE smtp_settings (
  organization_id text PRIMARY KEY REFERENCES organization(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  host text NOT NULL,
  port integer NOT NULL CHECK (port BETWEEN 1 AND 65535),
  security text NOT NULL CHECK (security IN ('tls', 'starttls')),
  username text NOT NULL,
  password jsonb,
  from_email text NOT NULL,
  reply_to text
);
--> statement-breakpoint
ALTER TABLE member ADD COLUMN team_invitation_pending boolean NOT NULL DEFAULT false;
