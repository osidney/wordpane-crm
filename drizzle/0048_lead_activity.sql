CREATE TABLE lead_activity (
  id text PRIMARY KEY,
  lead_id text NOT NULL REFERENCES lead(id) ON DELETE CASCADE,
  actor_id text REFERENCES "user"(id) ON DELETE SET NULL,
  kind text NOT NULL,
  body text NOT NULL,
  due timestamp,
  created_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX lead_activity_time ON lead_activity(lead_id, created_at);
