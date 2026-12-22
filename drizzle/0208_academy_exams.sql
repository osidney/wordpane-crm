CREATE TABLE academy_attempt (
 organization_id text NOT NULL,
 course_id uuid NOT NULL,
 member_id uuid NOT NULL,
 revision uuid NOT NULL,
 attempt integer NOT NULL CHECK(attempt BETWEEN 1 AND 10),
 score integer NOT NULL CHECK(score BETWEEN 0 AND 100),
 passed boolean NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,course_id,member_id,revision,attempt),
 FOREIGN KEY(organization_id,course_id) REFERENCES academy_course(organization_id,id) ON DELETE CASCADE,
 FOREIGN KEY(organization_id,member_id) REFERENCES customer_portal_member(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE academy_certificate ADD COLUMN signature text NOT NULL DEFAULT '', ADD COLUMN statement text NOT NULL DEFAULT '';
