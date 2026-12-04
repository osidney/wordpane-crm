CREATE TABLE crm_task (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  creator_id text REFERENCES member(id) ON DELETE SET NULL,
  assignee_id text REFERENCES member(id) ON DELETE SET NULL,
  participant_ids text[] NOT NULL DEFAULT '{}',
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  due_at timestamptz,
  reminder_minutes integer CHECK(reminder_minutes >= 0),
  reminder_seen_at timestamptz,
  links jsonb NOT NULL DEFAULT '[]',
  status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','done')),
  completed_at timestamptz,
  revision integer NOT NULL DEFAULT 1,
  request_id uuid NOT NULL,
  request_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(organization_id,creator_id,request_id),
  CHECK (reminder_minutes IS NULL OR due_at IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX crm_task_assigned ON crm_task(organization_id,assignee_id,status,due_at);
--> statement-breakpoint
CREATE INDEX crm_task_created ON crm_task(organization_id,creator_id);
--> statement-breakpoint
CREATE INDEX crm_task_participants ON crm_task USING gin(participant_ids);
--> statement-breakpoint
CREATE TABLE crm_task_comment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES crm_task(id) ON DELETE CASCADE,
  author_id text REFERENCES member(id) ON DELETE SET NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX crm_task_comment_thread ON crm_task_comment(task_id,created_at,id);
--> statement-breakpoint
CREATE TABLE crm_task_attachment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES crm_task(id) ON DELETE CASCADE,
  uploaded_by text REFERENCES member(id) ON DELETE SET NULL,
  name text NOT NULL,
  mime text NOT NULL,
  size integer NOT NULL CHECK(size > 0 AND size <= 5242880),
  content bytea NOT NULL CHECK (octet_length(content)=size),
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX crm_task_attachment_thread ON crm_task_attachment(task_id,created_at,id);
