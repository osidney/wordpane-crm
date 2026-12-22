ALTER TABLE crm_task
 ADD COLUMN priority smallint NOT NULL DEFAULT 0 CHECK(priority BETWEEN 0 AND 3),
 ADD COLUMN tags jsonb NOT NULL DEFAULT '[]',
 ADD COLUMN pinned boolean NOT NULL DEFAULT false,
 ADD COLUMN favorite boolean NOT NULL DEFAULT false,
 ADD COLUMN start_at timestamptz,
 ADD COLUMN estimate_minutes int CHECK(estimate_minutes>0),
 ADD COLUMN dependency_ids uuid[] NOT NULL DEFAULT '{}',
 ADD COLUMN reminders int[] NOT NULL DEFAULT '{}',
 ADD COLUMN spent_seconds int NOT NULL DEFAULT 0,
 ADD COLUMN timer_started_at timestamptz,
 ADD COLUMN timer_limit int,
 ADD CONSTRAINT task_valid_period CHECK(start_at IS NULL OR due_at IS NULL OR start_at<=due_at);
--> statement-breakpoint
CREATE INDEX crm_task_dependencies ON crm_task USING gin (dependency_ids);
--> statement-breakpoint
ALTER TABLE crm_task_series ADD COLUMN weekdays int[] NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE crm_task_coassignee_reminder ADD COLUMN seen_at timestamptz NOT NULL DEFAULT now();
--> statement-breakpoint
CREATE TABLE crm_task_history (
 id bigint generated always as identity primary key,
 task_id uuid NOT NULL REFERENCES crm_task(id) ON DELETE CASCADE,
 author_id text REFERENCES member(id) ON DELETE SET NULL,
 at timestamptz NOT NULL DEFAULT now(),
 changes text[] NOT NULL
);
--> statement-breakpoint
CREATE INDEX crm_task_history_by_task ON crm_task_history(task_id,id desc);
--> statement-breakpoint
CREATE FUNCTION crm_task_log_changes() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE diff text[];
BEGIN
 IF TG_OP='INSERT' THEN
   diff:=ARRAY['created'];
 ELSE
   SELECT array_agg(key) INTO diff FROM jsonb_each(to_jsonb(NEW)-ARRAY['updated_at','revision','reminder_seen_at','completed_at','request_hash','series_id','series_due_at']) WHERE value IS DISTINCT FROM to_jsonb(OLD)->key;
 END IF;
 IF diff IS NOT NULL THEN
  INSERT INTO crm_task_history(task_id,author_id,changes) VALUES (NEW.id,nullif(current_setting('crm.task_author',true),''),diff);
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER task_log_changes AFTER INSERT OR UPDATE ON crm_task FOR EACH ROW EXECUTE FUNCTION crm_task_log_changes();
