CREATE TABLE registration_completion (
  token_hash text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  contact_id text NOT NULL REFERENCES contact(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('contact','billing')),
  conversation_id text REFERENCES conversation(id) ON DELETE SET NULL,
  provider text,
  sender_ref text,
  recipient text,
  business_phone text,
  completed_at timestamptz,
  claimed_at timestamptz,
  status text NOT NULL DEFAULT 'issued' CHECK (status IN ('issued','pending','sending','sent','failed','uncertain','unavailable'))
);
--> statement-breakpoint
CREATE INDEX registration_completion_contact_idx ON registration_completion (organization_id,contact_id,completed_at DESC) WHERE completed_at IS NOT NULL;
--> statement-breakpoint
CREATE INDEX registration_completion_pending_idx ON registration_completion (completed_at) WHERE status IN ('pending','sending');
