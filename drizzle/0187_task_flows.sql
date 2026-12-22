CREATE TABLE task_flow (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 creator_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
 title text NOT NULL, steps jsonb NOT NULL, due_days integer NOT NULL,
 trigger_kind text NOT NULL, stage_id text, plan_id text,
 enabled_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (organization_id,id)
);
--> statement-breakpoint
CREATE INDEX task_flow_owner ON task_flow(organization_id,creator_id);
--> statement-breakpoint
CREATE TABLE task_flow_run (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 flow_id uuid NOT NULL, event_key text NOT NULL,
 task_id uuid REFERENCES crm_task(id) ON DELETE SET NULL,
 contact_id text REFERENCES contact(id) ON DELETE SET NULL,
 client_label text, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (organization_id,flow_id,event_key),
 FOREIGN KEY (organization_id,flow_id) REFERENCES task_flow(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX task_flow_portal ON task_flow_run(organization_id,contact_id) WHERE client_label IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX task_flow_task ON task_flow_run(task_id) WHERE task_id IS NOT NULL;
