ALTER TABLE customer_portal_member ADD COLUMN password_hash text;
--> statement-breakpoint
ALTER TABLE customer_portal_session
  ADD COLUMN session_id uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN device text NOT NULL DEFAULT 'Dispositivo não identificado',
  ADD COLUMN started_at timestamptz;
--> statement-breakpoint
CREATE UNIQUE INDEX customer_portal_session_identifier ON customer_portal_session (organization_id, member_id, session_id);
