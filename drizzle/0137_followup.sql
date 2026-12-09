CREATE TABLE IF NOT EXISTS followup_rule (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  stage_id text NOT NULL REFERENCES pipeline_stage(id) ON DELETE CASCADE,
  created_by text REFERENCES "user"(id) ON DELETE SET NULL,
  name text NOT NULL,
  steps jsonb NOT NULL,
  active boolean NOT NULL DEFAULT true,
  starts_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, stage_id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS followup_permission (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  contact_id text NOT NULL REFERENCES contact(id) ON DELETE CASCADE,
  allowed boolean NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now(),
  changed_by text REFERENCES "user"(id) ON DELETE SET NULL,
  PRIMARY KEY (organization_id, contact_id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS followup_run (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  conversation_id text NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
  lead_id text REFERENCES lead(id) ON DELETE CASCADE,
  lead_stage_id text,
  stage_event_id text REFERENCES lead_stage_event(id) ON DELETE CASCADE,
  rule_id uuid REFERENCES followup_rule(id) ON DELETE SET NULL,
  owner_id text REFERENCES member(id) ON DELETE SET NULL,
  title text NOT NULL,
  steps jsonb NOT NULL,
  step integer NOT NULL DEFAULT 0,
  seen_step integer NOT NULL DEFAULT -1,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','processing','sending','review','action','paused','done','stopped','uncertain')),
  due_at timestamptz NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  inbound_at timestamp,
  anchor_id text,
  connection_key text NOT NULL,
  draft text,
  detail text,
  claimed_at timestamptz,
  UNIQUE (organization_id, rule_id, stage_event_id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS followup_single_active_conversation
  ON followup_run (organization_id, conversation_id)
  WHERE state IN ('pending','processing','sending','review','action','paused','uncertain');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS followup_pending_due ON followup_run (due_at) WHERE state='pending';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS followup_history_idx ON followup_run (organization_id, started_at DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS followup_event (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  run_id uuid NOT NULL REFERENCES followup_run(id) ON DELETE CASCADE,
  kind text NOT NULL,
  detail text,
  message_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS followup_event_run ON followup_event (organization_id, run_id, created_at);
