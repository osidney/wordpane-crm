ALTER TABLE uazapi_credentials ADD COLUMN sync_policy jsonb,
  ADD COLUMN sync_since timestamp;
--> statement-breakpoint
CREATE TABLE uaz_sync_grant (
  organization_id text NOT NULL,
  account_key text NOT NULL,
  identity text NOT NULL,
  contact_id text REFERENCES contact(id) ON DELETE SET NULL,
  changed_at bigint NOT NULL,
  PRIMARY KEY (organization_id, account_key, identity),
  FOREIGN KEY (organization_id, account_key) REFERENCES uazapi_credentials(organization_id, account_key) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX uaz_sync_contact ON uaz_sync_grant(organization_id,account_key,contact_id);
