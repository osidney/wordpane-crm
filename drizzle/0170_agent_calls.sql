CREATE TABLE crm_call_connector (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id text NOT NULL,
  name text NOT NULL,
  secret jsonb,
  enabled boolean NOT NULL DEFAULT false,
  CHECK (NOT enabled OR secret IS NOT NULL),
  UNIQUE (organization_id,agent_id)
);
--> statement-breakpoint
CREATE TABLE crm_agent_call (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  remote_id text NOT NULL,
  conversation_id text REFERENCES conversation(id) ON DELETE CASCADE,
  started_at timestamptz NOT NULL,
  content jsonb NOT NULL,
  PRIMARY KEY(organization_id, remote_id)
);
--> statement-breakpoint
CREATE INDEX crm_agent_call_history ON crm_agent_call(organization_id,conversation_id,started_at DESC,remote_id);
