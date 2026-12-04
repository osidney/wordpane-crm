CREATE TABLE crm_proposal_fulfillment (
  proposal_id uuid PRIMARY KEY REFERENCES crm_proposal(id) ON DELETE CASCADE,
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  environment text NOT NULL CHECK (environment IN ('production','sandbox')),
  recipient_id text REFERENCES contact(id) ON DELETE SET NULL,
  lead_id text,
  proposal_sent_at timestamptz,
  billing_complete boolean NOT NULL DEFAULT false,
  billing_error text,
  retry_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX crm_proposal_due_work ON crm_proposal_fulfillment(retry_at) WHERE NOT billing_complete;
--> statement-breakpoint
CREATE TABLE crm_proposal_dispatch (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  proposal_id uuid NOT NULL REFERENCES crm_proposal(id) ON DELETE CASCADE,
  request_id text NOT NULL,
  kind text NOT NULL CHECK(kind IN ('proposal','invoice')),
  state text NOT NULL CHECK(state IN ('sending','sent','uncertain','rejected')),
  started_at timestamptz NOT NULL DEFAULT now(),
  message_id text,
  PRIMARY KEY(proposal_id,kind,request_id)
);
--> statement-breakpoint
CREATE TABLE crm_proposal_operation (
  proposal_id uuid PRIMARY KEY REFERENCES crm_proposal(id) ON DELETE CASCADE,
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  token uuid NOT NULL,
  expires_at timestamptz NOT NULL
);
