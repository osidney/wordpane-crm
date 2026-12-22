CREATE TABLE academy_course (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 data jsonb NOT NULL,
 updated_at timestamptz(3) NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY (organization_id,id)
);
--> statement-breakpoint
CREATE TABLE academy_grant (
 organization_id text NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 course_id uuid NOT NULL,
 member_id uuid,
 service_id text,
 starts_at timestamptz,
 ends_at timestamptz,
 PRIMARY KEY (organization_id,id),
 FOREIGN KEY (organization_id,course_id) REFERENCES academy_course(organization_id,id) ON DELETE CASCADE,
 FOREIGN KEY (organization_id,member_id) REFERENCES customer_portal_member(organization_id,id) ON DELETE CASCADE,
 FOREIGN KEY (organization_id,service_id) REFERENCES commerce_plan(organization_id,id) ON DELETE CASCADE,
 CHECK(num_nonnulls(member_id,service_id)=1),
 CHECK(starts_at<ends_at),
 UNIQUE NULLS NOT DISTINCT (organization_id,course_id,member_id,service_id)
);
--> statement-breakpoint
CREATE TABLE academy_progress (
 organization_id text NOT NULL,
 member_id uuid NOT NULL,
 course_id uuid NOT NULL,
 lesson_id uuid NOT NULL,
 done boolean NOT NULL DEFAULT false,
 note text NOT NULL DEFAULT '',
 seconds integer NOT NULL DEFAULT 0,
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (organization_id,member_id,course_id,lesson_id),
 FOREIGN KEY (organization_id,member_id) REFERENCES customer_portal_member(organization_id,id) ON DELETE CASCADE,
 FOREIGN KEY (organization_id,course_id) REFERENCES academy_course(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE academy_certificate (
 organization_id text NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 member_id uuid NOT NULL,
 course_id uuid NOT NULL,
 title text NOT NULL,
 student text NOT NULL,
 instructor text NOT NULL,
 minutes integer NOT NULL,
 issued_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (organization_id,id),
 UNIQUE (organization_id,member_id,course_id),
 FOREIGN KEY (organization_id,member_id) REFERENCES customer_portal_member(organization_id,id) ON DELETE CASCADE,
 FOREIGN KEY (organization_id,course_id) REFERENCES academy_course(organization_id,id) ON DELETE CASCADE
);
