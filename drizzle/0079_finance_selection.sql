CREATE TABLE finance_selection (
  organization_id text NOT NULL REFERENCES organization ON DELETE CASCADE,
  environment text NOT NULL,
  provider_id text NOT NULL,
  title text NOT NULL,
  PRIMARY KEY (organization_id, environment, provider_id)
);
