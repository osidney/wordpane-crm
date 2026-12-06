CREATE TABLE customer_portal_member (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  contact_id text NOT NULL REFERENCES contact(id) ON DELETE CASCADE,
  email text NOT NULL CHECK (email = lower(email)),
  role text NOT NULL CHECK (role IN ('manager', 'support', 'finance')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, id),
  UNIQUE (organization_id, email)
);
--> statement-breakpoint
CREATE INDEX customer_portal_member_contact ON customer_portal_member(organization_id, contact_id) WHERE active;
--> statement-breakpoint
CREATE TABLE customer_portal_code (
  organization_id text NOT NULL,
  member_id uuid NOT NULL,
  digest text NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  PRIMARY KEY (organization_id, member_id),
  FOREIGN KEY (organization_id, member_id) REFERENCES customer_portal_member(organization_id, id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE customer_portal_session (
  organization_id text NOT NULL,
  digest text NOT NULL,
  member_id uuid NOT NULL,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (organization_id, digest),
  FOREIGN KEY (organization_id, member_id) REFERENCES customer_portal_member(organization_id, id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX customer_portal_session_member ON customer_portal_session(organization_id, member_id);
--> statement-breakpoint
CREATE TABLE customer_portal_request (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  contact_id text NOT NULL REFERENCES contact(id) ON DELETE CASCADE,
  title text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','progress','waiting','resolved')),
  task_id uuid REFERENCES crm_task(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, id)
);
--> statement-breakpoint
CREATE INDEX customer_portal_request_contact ON customer_portal_request(organization_id, contact_id, updated_at DESC);
--> statement-breakpoint
CREATE INDEX customer_portal_request_inbox ON customer_portal_request(organization_id, updated_at DESC);
--> statement-breakpoint
CREATE TABLE customer_portal_message (
  organization_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL,
  author text NOT NULL CHECK (author IN ('customer','team')),
  body text NOT NULL,
  attachment_name text,
  attachment bytea CHECK (octet_length(attachment) <= 2097152),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, id),
  FOREIGN KEY (organization_id, request_id) REFERENCES customer_portal_request(organization_id, id) ON DELETE CASCADE,
  CHECK ((attachment_name IS NULL) = (attachment IS NULL))
);
--> statement-breakpoint
CREATE INDEX customer_portal_message_thread ON customer_portal_message(organization_id, request_id, created_at, id);
