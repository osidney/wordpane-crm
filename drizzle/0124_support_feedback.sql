ALTER TABLE "conversation" ADD COLUMN "feedback_closed_at" timestamptz;
--> statement-breakpoint
ALTER TABLE "message" ADD COLUMN "feedback_operator_id" text REFERENCES "member"("id") ON DELETE SET NULL;
--> statement-breakpoint
CREATE TABLE "support_feedback_settings" (
  "organization_id" text PRIMARY KEY REFERENCES "organization"("id") ON DELETE CASCADE,
  "config" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "support_feedback" (
  "id" uuid PRIMARY KEY,
  "organization_id" text NOT NULL REFERENCES "organization"("id") ON DELETE CASCADE,
  "conversation_id" text NOT NULL REFERENCES "conversation"("id") ON DELETE CASCADE,
  "operator_id" text REFERENCES "member"("id") ON DELETE SET NULL,
  "operator_name" text,
  "requested_by" text REFERENCES "user"("id") ON DELETE SET NULL,
  "connection_key" text NOT NULL,
  "kind" text NOT NULL CHECK ("kind" IN ('human','ai','mixed')),
  "state" text NOT NULL DEFAULT 'pending' CHECK ("state" IN ('pending','sending','sent','failed','uncertain','cancelled')),
  "closed_at" timestamptz NOT NULL,
  "send_at" timestamptz NOT NULL,
  "expires_at" timestamptz NOT NULL,
  "claimed_at" timestamptz,
  "sent_at" timestamptz,
  "score" integer CHECK ("score" BETWEEN 1 AND 5),
  "comment" text CHECK (char_length("comment") <= 1000),
  "rated_at" timestamptz,
  "reviewed_at" timestamptz,
  "reviewed_by" text REFERENCES "user"("id") ON DELETE SET NULL,
  "resolution" text CHECK (char_length("resolution") <= 1000),
  "error" text,
  UNIQUE ("conversation_id","closed_at")
);
--> statement-breakpoint
CREATE INDEX "support_feedback_queue" ON "support_feedback" ("send_at") WHERE "state" = 'pending';
--> statement-breakpoint
CREATE INDEX "support_feedback_org_period" ON "support_feedback" ("organization_id","closed_at");
--> statement-breakpoint
CREATE INDEX "support_feedback_conversation" ON "support_feedback" ("conversation_id","closed_at" DESC);
