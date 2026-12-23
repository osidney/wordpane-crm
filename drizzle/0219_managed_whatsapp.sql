ALTER TABLE uazapi_credentials ADD COLUMN platform_connection_id uuid;
--> statement-breakpoint
CREATE UNIQUE INDEX uazapi_managed_idx ON uazapi_credentials(platform_connection_id);
--> statement-breakpoint
CREATE TABLE platform_whatsapp_sync (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  connection_id uuid NOT NULL,
  last_request bigint NOT NULL,
  PRIMARY KEY (organization_id, connection_id)
);
