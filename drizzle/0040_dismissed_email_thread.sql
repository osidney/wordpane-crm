CREATE TABLE "dismissed_email_thread" (
  "organization_id" text NOT NULL REFERENCES "organization"("id") ON DELETE CASCADE,
  "thread_key" text NOT NULL,
  "dismissed_at" timestamp NOT NULL DEFAULT now(),
  PRIMARY KEY ("organization_id", "thread_key")
);
