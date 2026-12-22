CREATE TABLE onboarding_progress (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  profile text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'new',
  completed text[] NOT NULL DEFAULT '{}',
  visited text[] NOT NULL DEFAULT '{}',
  total integer NOT NULL DEFAULT 0,
  last_step text,
  started_at timestamp,
  updated_at timestamp NOT NULL DEFAULT now(),
  completed_at timestamp,
  PRIMARY KEY (organization_id,user_id)
);
--> statement-breakpoint
-- Não interrompa quem já usava o CRM antes desta versão.
INSERT INTO onboarding_progress (organization_id,user_id,status)
SELECT DISTINCT organization_id,user_id,'legacy' FROM member WHERE NOT team_invitation_pending;
