CREATE TABLE crm_task_list (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  member_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
  UNIQUE (organization_id,member_id,id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX crm_task_list_name ON crm_task_list (organization_id,member_id,lower(name));
--> statement-breakpoint
CREATE TABLE crm_task_list_item (
  task_id uuid NOT NULL REFERENCES crm_task(id) ON DELETE CASCADE,
  member_id text NOT NULL,
  organization_id text NOT NULL,
  list_id uuid NOT NULL,
  PRIMARY KEY (task_id,member_id),
  FOREIGN KEY (organization_id,member_id,list_id)
    REFERENCES crm_task_list(organization_id,member_id,id) ON DELETE CASCADE
);
