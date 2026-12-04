ALTER TABLE crm_task ADD COLUMN parent_id uuid REFERENCES crm_task(id) ON DELETE CASCADE,
  ADD CONSTRAINT crm_task_not_own_parent CHECK (parent_id IS DISTINCT FROM id);
--> statement-breakpoint
CREATE INDEX crm_task_children ON crm_task(organization_id,parent_id,status,due_at) WHERE parent_id IS NOT NULL;
