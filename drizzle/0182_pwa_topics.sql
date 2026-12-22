ALTER TABLE member ADD COLUMN pwa_topics text[] NOT NULL DEFAULT ARRAY['inbox']::text[];
--> statement-breakpoint
CREATE TABLE pwa_delivery (
  organization_id text NOT NULL,
  session_id text NOT NULL,
  event_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,session_id,event_hash),
  FOREIGN KEY (organization_id,session_id) REFERENCES pwa_push(organization_id,session_id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX pwa_delivery_created ON pwa_delivery (created_at);
