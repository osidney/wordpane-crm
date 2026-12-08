ALTER TABLE agency_project
  ADD COLUMN owner_id text REFERENCES member(id) ON DELETE SET NULL,
  ADD COLUMN proposal_id uuid REFERENCES crm_proposal(id) ON DELETE SET NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX agency_project_proposal ON agency_project (organization_id,proposal_id) WHERE proposal_id IS NOT NULL;
--> statement-breakpoint
CREATE TABLE project_template (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  milestones text[] NOT NULL,
  PRIMARY KEY (organization_id,id)
);
--> statement-breakpoint
CREATE TABLE project_milestone (
  organization_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL,
  title text NOT NULL,
  due_date date,
  position integer NOT NULL,
  done boolean NOT NULL DEFAULT false,
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,project_id) REFERENCES agency_project(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX project_milestone_project ON project_milestone(organization_id,project_id,position);
--> statement-breakpoint
CREATE TABLE project_entry (
  organization_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL,
  actor_id text REFERENCES "user"(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('event','note','link','time','cost')),
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  url text,
  entry_date date,
  quantity integer,
  billable boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,project_id) REFERENCES agency_project(organization_id,id) ON DELETE CASCADE,
  CHECK ((kind IN ('time','cost') AND quantity > 0 AND entry_date IS NOT NULL) OR (kind NOT IN ('time','cost') AND quantity IS NULL))
);
--> statement-breakpoint
CREATE INDEX project_entry_project ON project_entry(organization_id,project_id,kind,created_at DESC);
--> statement-breakpoint
CREATE TABLE project_maintenance (
  organization_id text NOT NULL,
  account_id uuid NOT NULL,
  adjustments integer NOT NULL CHECK (adjustments BETWEEN 0 AND 500),
  pages integer NOT NULL CHECK (pages BETWEEN 0 AND 500),
  PRIMARY KEY (organization_id,account_id),
  FOREIGN KEY (organization_id,account_id) REFERENCES agency_account(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE project_maintenance_use (
  organization_id text NOT NULL,
  account_id uuid NOT NULL,
  request_id uuid NOT NULL,
  project_id uuid NOT NULL,
  period date NOT NULL,
  kind text NOT NULL CHECK (kind IN ('adjustment','page')),
  PRIMARY KEY (organization_id,request_id),
  FOREIGN KEY (organization_id,account_id) REFERENCES project_maintenance(organization_id,account_id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id,request_id) REFERENCES customer_portal_request(organization_id,id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id,project_id) REFERENCES agency_project(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX project_maintenance_period ON project_maintenance_use(organization_id,account_id,period,kind);
