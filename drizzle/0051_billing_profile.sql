CREATE TABLE "billing_profile" (
  "contact_id" text PRIMARY KEY REFERENCES "contact"("id") ON DELETE CASCADE,
  "organization_id" text NOT NULL REFERENCES "organization"("id") ON DELETE CASCADE,
  "details" jsonb,
  "link_hash" text,
  "expires_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "agent_billing_offer" (
  "lead_id" text PRIMARY KEY REFERENCES "lead"("id") ON DELETE CASCADE,
  "organization_id" text NOT NULL REFERENCES "organization"("id") ON DELETE CASCADE,
  "terms" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "asaas_charge" ADD COLUMN "agent_issued" boolean NOT NULL DEFAULT false;
