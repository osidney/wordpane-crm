ALTER TABLE sales_funnel ADD COLUMN ai_mode text NOT NULL DEFAULT 'manual' CHECK (ai_mode IN ('manual','suggest','automatic')),
  ADD COLUMN ai_rules jsonb NOT NULL DEFAULT '[]'::jsonb;
--> statement-breakpoint
CREATE TABLE funnel_ai_suggestion (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  lead_id text NOT NULL REFERENCES lead(id) ON DELETE CASCADE,
  conversation_id text NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
  from_stage text NOT NULL,
  to_stage text NOT NULL,
  evidence_id text,
  reason text NOT NULL,
  next_action text,
  state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','applied','dismissed')),
  reviewed_by text REFERENCES "user"(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX funnel_ai_suggestion_event ON funnel_ai_suggestion
  (organization_id,lead_id,from_stage,to_stage,coalesce(evidence_id,''));
--> statement-breakpoint
CREATE INDEX funnel_ai_suggestion_latest ON funnel_ai_suggestion(organization_id,lead_id,created_at DESC) WHERE state='pending';
--> statement-breakpoint
ALTER TABLE sales_funnel ADD COLUMN ai_accepted_stage text;
--> statement-breakpoint
CREATE TABLE funnel_proposal_stage_receipt (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  proposal_id uuid NOT NULL REFERENCES crm_proposal(id) ON DELETE CASCADE,
  PRIMARY KEY(organization_id,proposal_id)
);
