CREATE TABLE crm_preference (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 section text NOT NULL,
 subject text NOT NULL DEFAULT '',
 value jsonb NOT NULL,
 revision integer NOT NULL DEFAULT 1,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (organization_id, section, subject)
);
--> statement-breakpoint
CREATE TABLE crm_settings_activity (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 actor text REFERENCES "user"(id) ON DELETE SET NULL,
 action text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX crm_settings_recent ON crm_settings_activity(organization_id,created_at DESC);

--> statement-breakpoint
ALTER TABLE lead ADD COLUMN custom_fields_encrypted text, ADD COLUMN custom_fields_revision integer NOT NULL DEFAULT 0;
