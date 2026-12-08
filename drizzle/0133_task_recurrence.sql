CREATE TABLE crm_task_series (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  creator_id text REFERENCES member(id) ON DELETE SET NULL,
  template jsonb NOT NULL,
  frequency text NOT NULL CHECK (frequency IN ('days','months')),
  interval_count integer NOT NULL CHECK (interval_count BETWEEN 1 AND 365),
  lead_days integer NOT NULL CHECK (lead_days BETWEEN 0 AND 365),
  timezone text NOT NULL,
  anchor_due timestamptz NOT NULL,
  next_index integer NOT NULL CHECK (next_index > 0),
  next_create timestamptz NOT NULL,
  active boolean NOT NULL DEFAULT true,
  revision integer NOT NULL DEFAULT 1,
  PRIMARY KEY (organization_id,id)
);
--> statement-breakpoint
CREATE INDEX crm_task_series_pending ON crm_task_series(next_create) WHERE active;
--> statement-breakpoint
ALTER TABLE crm_task ADD COLUMN coassignee_ids text[] NOT NULL DEFAULT '{}',
  ADD COLUMN series_id uuid,
  ADD COLUMN series_due_at timestamptz,
  ADD FOREIGN KEY (organization_id,series_id) REFERENCES crm_task_series(organization_id,id);
--> statement-breakpoint
CREATE INDEX crm_task_coassignees ON crm_task USING gin(coassignee_ids);
--> statement-breakpoint
CREATE UNIQUE INDEX crm_task_occurrence ON crm_task(organization_id,series_id,series_due_at) WHERE series_id IS NOT NULL;
--> statement-breakpoint
CREATE TABLE crm_task_coassignee_reminder (
  task_id uuid NOT NULL REFERENCES crm_task(id) ON DELETE CASCADE,
  member_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  PRIMARY KEY(task_id,member_id)
);
