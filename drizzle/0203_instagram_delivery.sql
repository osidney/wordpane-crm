CREATE TABLE instagram_delivery (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 automation_id uuid NOT NULL REFERENCES instagram_automation(id) ON DELETE CASCADE,
 event_id uuid NOT NULL REFERENCES instagram_automation_event(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('link','download','provider')),
 asset_id text REFERENCES media_asset(id) ON DELETE CASCADE,
 destination text,
 expires_at timestamptz NOT NULL,
 first_access timestamptz,
 CHECK ((kind='link' AND destination IS NOT NULL AND asset_id IS NULL) OR
       (kind<>'link' AND destination IS NULL AND asset_id IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX instagram_delivery_by_rule ON instagram_delivery(organization_id,automation_id,kind) WHERE first_access IS NOT NULL;
--> statement-breakpoint
CREATE INDEX instagram_delivery_event ON instagram_delivery(event_id);
