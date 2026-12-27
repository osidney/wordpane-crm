ALTER TABLE academy_rules
 ADD COLUMN start_days smallint NOT NULL DEFAULT 3 CHECK (start_days BETWEEN 1 AND 90),
 ADD COLUMN idle_days smallint NOT NULL DEFAULT 7 CHECK (idle_days BETWEEN 1 AND 90),
 ADD COLUMN reminder_channel text NOT NULL DEFAULT 'email' CHECK (reminder_channel IN ('email','whatsapp')),
 ADD COLUMN reminder_interval smallint NOT NULL DEFAULT 7 CHECK (reminder_interval BETWEEN 1 AND 30),
 ADD COLUMN reminder_limit smallint NOT NULL DEFAULT 1 CHECK (reminder_limit BETWEEN 1 AND 5),
 ADD COLUMN weekly_goal smallint NOT NULL DEFAULT 3 CHECK (weekly_goal BETWEEN 1 AND 30);
--> statement-breakpoint
CREATE TABLE academy_goal (
 organization_id text NOT NULL,
 member_id uuid NOT NULL,
 weekly_goal smallint CHECK (weekly_goal BETWEEN 1 AND 30),
 muted boolean NOT NULL DEFAULT false,
 whatsapp boolean NOT NULL DEFAULT false,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (organization_id,member_id),
 FOREIGN KEY (organization_id,member_id) REFERENCES customer_portal_member(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
-- A data de edição de anotações não indica quando a aula foi concluída.
ALTER TABLE academy_progress ADD COLUMN completed_at timestamptz;
--> statement-breakpoint
CREATE FUNCTION academy_first_completion() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.done AND (TG_OP = 'INSERT' OR NOT OLD.done) AND NEW.completed_at IS NULL THEN
   NEW.completed_at = now();
 END IF;
 RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER academy_progress_completion BEFORE INSERT OR UPDATE OF done ON academy_progress
 FOR EACH ROW EXECUTE FUNCTION academy_first_completion();
--> statement-breakpoint
CREATE INDEX academy_completion_week ON academy_progress (organization_id, completed_at, member_id)
 WHERE completed_at IS NOT NULL AND done;
