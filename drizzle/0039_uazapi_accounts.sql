ALTER TABLE uazapi_credentials ADD COLUMN account_key text NOT NULL DEFAULT 'principal';
--> statement-breakpoint
ALTER TABLE uazapi_credentials ADD COLUMN active boolean NOT NULL DEFAULT true;
--> statement-breakpoint
ALTER TABLE uazapi_credentials DROP CONSTRAINT uazapi_credentials_pkey;
--> statement-breakpoint
ALTER TABLE uazapi_credentials ADD PRIMARY KEY (organization_id, account_key);
--> statement-breakpoint
DROP INDEX uazapi_instance_idx;
--> statement-breakpoint
CREATE UNIQUE INDEX uazapi_instance_idx ON uazapi_credentials (base_url, instance_id) WHERE active;
--> statement-breakpoint
CREATE UNIQUE INDEX uazapi_org_instance_idx ON uazapi_credentials (organization_id, base_url, instance_id);
