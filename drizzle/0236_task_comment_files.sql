ALTER TABLE crm_task_comment ADD CONSTRAINT crm_task_comment_task_id_id UNIQUE (task_id, id);
--> statement-breakpoint
ALTER TABLE crm_task_attachment
  ADD COLUMN comment_id uuid,
  ADD CONSTRAINT crm_task_attachment_comment_fk FOREIGN KEY (task_id, comment_id)
    REFERENCES crm_task_comment (task_id, id) ON DELETE CASCADE;
--> statement-breakpoint
CREATE INDEX crm_task_attachment_comment ON crm_task_attachment (task_id, comment_id)
  WHERE comment_id IS NOT NULL;
