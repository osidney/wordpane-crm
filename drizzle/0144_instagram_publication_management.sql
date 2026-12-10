ALTER TABLE "instagram_automation_event"
  ADD COLUMN "comment_deleted_at" timestamptz,
  ADD COLUMN "comment_delete_started_at" timestamptz,
  ADD COLUMN "comment_parent_id" text,
  ADD COLUMN "comment_can_reply" boolean NOT NULL DEFAULT true,
  ADD COLUMN "comment_thread" jsonb NOT NULL DEFAULT '[]',
  ADD COLUMN "repeat_reset_at" timestamptz;
--> statement-breakpoint
DROP INDEX "instagram_automation_once_per_person";
--> statement-breakpoint
CREATE INDEX "instagram_automation_person_history"
  ON "instagram_automation_event" ("organization_id","connection_key","automation_id","person_id","kind","received_at" DESC)
  WHERE "automation_id" IS NOT NULL;
--> statement-breakpoint
CREATE TABLE "instagram_publication_policy" (
  "organization_id" text NOT NULL REFERENCES "organization"("id") ON DELETE CASCADE,
  "connection_key" text NOT NULL,
  "post_id" text NOT NULL,
  "mode" text NOT NULL CHECK ("mode" IN ('manual','review','automatic')),
  "guidance" text NOT NULL DEFAULT '',
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("organization_id","connection_key","post_id")
);
--> statement-breakpoint
CREATE TABLE "instagram_story_reply" (
  "organization_id" text NOT NULL REFERENCES "organization"("id") ON DELETE CASCADE,
  "connection_key" text NOT NULL,
  "external_id" text NOT NULL,
  "story_id" text,
  "conversation_id" text REFERENCES "conversation"("id") ON DELETE SET NULL,
  "person_name" text,
  "text" text NOT NULL,
  "is_mention" boolean NOT NULL,
  "received_at" timestamptz NOT NULL,
  "draft" text,
  "status" text NOT NULL DEFAULT 'received',
  PRIMARY KEY ("organization_id","connection_key","external_id")
);
--> statement-breakpoint
CREATE INDEX "instagram_story_reply_recent" ON "instagram_story_reply" ("organization_id","connection_key","received_at" DESC);
