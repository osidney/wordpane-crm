CREATE TABLE academy_brand(
 organization_id text PRIMARY KEY REFERENCES organization(id) ON DELETE CASCADE,
 name text NOT NULL,
 headline text NOT NULL,
 accent text NOT NULL,
 banner text NOT NULL
);
--> statement-breakpoint
CREATE TABLE academy_offer(
 organization_id text NOT NULL, plan_id text NOT NULL, enabled boolean NOT NULL,
 coupon text NOT NULL, percent int NOT NULL CHECK(percent BETWEEN 0 AND 99),
 expires date, revision uuid NOT NULL DEFAULT gen_random_uuid(),
 PRIMARY KEY(organization_id,plan_id),
 FOREIGN KEY(organization_id,plan_id) REFERENCES commerce_plan(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE academy_package(
 organization_id text NOT NULL, plan_id text NOT NULL, course_id uuid NOT NULL,
 PRIMARY KEY(organization_id,plan_id,course_id),
 FOREIGN KEY(organization_id,plan_id) REFERENCES academy_offer(organization_id,plan_id) ON DELETE CASCADE,
 FOREIGN KEY(organization_id,course_id) REFERENCES academy_course(organization_id,id) ON DELETE RESTRICT
);
--> statement-breakpoint
-- Reavaliar em cada acesso, sem gravar uma segunda matrícula que sobreviva a estorno.
CREATE VIEW academy_paid_contract AS
 SELECT c.organization_id,c.contact_id,c.plan_id,c.id
 FROM commerce_contract c
 JOIN settings_module sm ON sm.organization_id=c.organization_id AND sm.module='commerce'
 CROSS JOIN LATERAL (SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date AS today) d
 WHERE c.state='active' AND c.starts_on<=today AND today<c.ends_on
 AND (SELECT count(DISTINCT o.part) FROM commerce_order o
 JOIN LATERAL (SELECT b.status,b.due,b.amount FROM commerce_bill b
 WHERE b.organization_id=o.organization_id AND b.order_id=o.id AND b.environment=o.environment
 AND (b.due<=today OR b.due=o.due)
 ORDER BY b.due DESC, b.status NOT IN ('RECEIVED','CONFIRMED','RECEIVED_IN_CASH') DESC LIMIT 1) x ON true
 WHERE o.organization_id=c.organization_id AND o.contract_id=c.id
 AND o.environment='production' AND o.state IN ('ready','checking')
 AND x.amount>=o.amount AND x.status IN ('RECEIVED','CONFIRMED','RECEIVED_IN_CASH')
 AND (NOT o.recurring OR today < x.due + CASE c.snapshot->>'cycle'
 WHEN 'monthly' THEN interval '1 month' WHEN 'quarterly' THEN interval '3 months'
 WHEN 'semiannual' THEN interval '6 months' WHEN 'yearly' THEN interval '1 year' END))
 = CASE WHEN (c.snapshot->>'setup')::int>0 THEN 2 ELSE 1 END;
