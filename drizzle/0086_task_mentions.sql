CREATE TABLE crm_task_mention (
  comment_id uuid NOT NULL REFERENCES crm_task_comment(id) ON DELETE CASCADE,
  member_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  seen_at timestamptz,
  PRIMARY KEY(comment_id, member_id)
);
--> statement-breakpoint
CREATE INDEX crm_task_mention_unread ON crm_task_mention(member_id) WHERE seen_at IS NULL;
