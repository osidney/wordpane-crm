ALTER TABLE funnel_ai_suggestion ADD COLUMN quote jsonb;
--> statement-breakpoint
CREATE TABLE funnel_quote_execution (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  lead_id text NOT NULL REFERENCES lead(id) ON DELETE CASCADE,
  conversation_id text NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
  stage_id text NOT NULL,
  evidence_id text NOT NULL,
  product_id uuid REFERENCES proposal_product(id) ON DELETE SET NULL,
  task_id uuid REFERENCES crm_task(id) ON DELETE SET NULL,
  proposal_id uuid REFERENCES crm_proposal(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, conversation_id, stage_id, evidence_id)
);
--> statement-breakpoint
UPDATE sales_funnel SET ai_rules = CASE
  WHEN pg_input_is_valid(ai_rules #>> '{}','jsonb') THEN
    CASE WHEN jsonb_typeof((ai_rules #>> '{}')::jsonb)='array' THEN (ai_rules #>> '{}')::jsonb ELSE '[]'::jsonb END
  ELSE '[]'::jsonb END
WHERE jsonb_typeof(ai_rules)='string';
