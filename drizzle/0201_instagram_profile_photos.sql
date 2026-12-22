CREATE TABLE instagram_profile_photo (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  account_id text NOT NULL,
  participant_id text NOT NULL,
  url text NOT NULL,
  refreshed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(organization_id, account_id, participant_id)
);
