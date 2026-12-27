CREATE TABLE "salvy_connection" (
  "organization_id" text PRIMARY KEY NOT NULL REFERENCES "organization"("id") ON DELETE CASCADE,
  "secret" jsonb,
  "revision" uuid DEFAULT gen_random_uuid() NOT NULL,
  "pending" jsonb,
  "demo_name" text
);
