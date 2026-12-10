CREATE TABLE "instagram_automation" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" text NOT NULL REFERENCES "organization"("id") ON DELETE CASCADE,
  "connection_key" text NOT NULL,
  "name" text NOT NULL,
  "post_id" text,
  "settings" jsonb NOT NULL,
  "active_since" timestamptz,
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX "instagram_automation_org_scope" ON "instagram_automation" ("organization_id","connection_key","post_id");
--> statement-breakpoint
CREATE TABLE "instagram_automation_event" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" text NOT NULL REFERENCES "organization"("id") ON DELETE CASCADE,
  "connection_key" text NOT NULL,
  "automation_id" uuid REFERENCES "instagram_automation"("id") ON DELETE SET NULL,
  "kind" text NOT NULL CHECK ("kind" IN ('comment','direct')),
  "external_id" text NOT NULL,
  "post_id" text,
  "person_id" text NOT NULL,
  "person_name" text,
  "text" text NOT NULL,
  "received_at" timestamptz NOT NULL,
  "state" text NOT NULL DEFAULT 'observed' CHECK ("state" IN ('observed','processing','completed','failed')),
  "started_at" timestamptz,
  "lead_id" text REFERENCES "lead"("id") ON DELETE SET NULL,
  "funnel_result" text,
  "direct_sent_at" timestamptz,
  "direct_recipient_id" text,
  "public_status" text CHECK ("public_status" IN ('sending','sent','failed','uncertain')),
  "detail" text,
  UNIQUE ("organization_id","connection_key","kind","external_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "instagram_automation_once_per_person"
  ON "instagram_automation_event" ("organization_id","connection_key","automation_id","person_id","kind")
  WHERE "automation_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX "instagram_automation_event_org_date" ON "instagram_automation_event" ("organization_id","received_at" DESC,"id" DESC);
--> statement-breakpoint
CREATE INDEX "instagram_automation_event_lead" ON "instagram_automation_event" ("organization_id","lead_id","received_at" DESC) WHERE "kind"='comment';
