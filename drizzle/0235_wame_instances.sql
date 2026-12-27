CREATE TABLE crm_wame_instance (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  name text NOT NULL,
  key_fingerprint text NOT NULL UNIQUE,
  key_last4 text NOT NULL,
  secret jsonb,
  webhook_hash text UNIQUE,
  connected boolean NOT NULL,
  blocked boolean NOT NULL,
  webhook text NOT NULL CHECK (webhook IN ('enabled','disabled','unknown')),
  enabled_channels text[] NOT NULL DEFAULT '{}',
  last_inbound jsonb NOT NULL DEFAULT '{}',
  checked_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  CHECK (enabled_channels <@ ARRAY['whatsapp','instagram','messenger','telegram']::text[]),
  CHECK ((removed_at IS NULL AND secret IS NOT NULL AND webhook_hash IS NOT NULL)
      OR (removed_at IS NOT NULL AND secret IS NULL AND webhook_hash IS NULL AND cardinality(enabled_channels)=0))
);
--> statement-breakpoint
CREATE UNIQUE INDEX crm_wame_active_name
 ON crm_wame_instance(organization_id, lower(name)) WHERE removed_at IS NULL;
