ALTER TABLE academy_grant ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
--> statement-breakpoint
CREATE TABLE academy_activity (
 organization_id text NOT NULL, member_id uuid NOT NULL,course_id uuid NOT NULL,lesson_id uuid NOT NULL,
 watched integer NOT NULL DEFAULT 0 CHECK(watched>=0),questions integer NOT NULL DEFAULT 0,
 heartbeat timestamptz,
 PRIMARY KEY(organization_id,member_id,course_id,lesson_id),
 FOREIGN KEY(organization_id,member_id) REFERENCES customer_portal_member(organization_id,id) ON DELETE CASCADE,
 FOREIGN KEY(organization_id,course_id) REFERENCES academy_course(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE academy_rules (
 organization_id text PRIMARY KEY REFERENCES organization(id) ON DELETE CASCADE,
 user_id text NOT NULL, reminders boolean NOT NULL, support boolean NOT NULL, news boolean NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE academy_notice (
 organization_id text NOT NULL,member_id uuid NOT NULL,course_id uuid NOT NULL,
 event text NOT NULL, state text NOT NULL DEFAULT 'pending',created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,member_id,course_id,event),
 FOREIGN KEY(organization_id,member_id) REFERENCES customer_portal_member(organization_id,id) ON DELETE CASCADE,
 FOREIGN KEY(organization_id,course_id) REFERENCES academy_course(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE academy_course ADD COLUMN lesson_added_at timestamptz;
--> statement-breakpoint
CREATE FUNCTION academy_detect_lesson() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.data->>'published'='true' AND EXISTS (
 SELECT 1 FROM jsonb_array_elements(NEW.data->'lessons') n
 WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(OLD.data->'lessons') o WHERE o->>'id'=n->>'id')
 ) THEN NEW.lesson_added_at=now(); END IF;
 RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER academy_new_lesson BEFORE UPDATE OF data ON academy_course FOR EACH ROW EXECUTE FUNCTION academy_detect_lesson();
