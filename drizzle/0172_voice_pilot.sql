CREATE TABLE crm_voice_pilot (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  id uuid PRIMARY KEY,
  connector_id uuid NOT NULL REFERENCES crm_call_connector(id) ON DELETE CASCADE,
  actor text NOT NULL,
  state text NOT NULL CHECK (state IN ('pending','accepted','rejected','unknown')),
  remote_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX crm_voice_pilot_recent ON crm_voice_pilot(connector_id,created_at DESC);
