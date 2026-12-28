CREATE TABLE prospect_list (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 name text NOT NULL CHECK(char_length(btrim(name)) between 1 and 100),
 archived boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,id)
);
CREATE UNIQUE INDEX prospect_list_name ON prospect_list(organization_id,lower(name)) WHERE NOT archived;
CREATE TABLE prospect_list_item (
 organization_id text NOT NULL,
 list_id uuid NOT NULL,
 company_id uuid NOT NULL,
 added_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,list_id,company_id),
 FOREIGN KEY(organization_id,list_id) REFERENCES prospect_list(organization_id,id) ON DELETE CASCADE,
 FOREIGN KEY(organization_id,company_id) REFERENCES prospect_company(organization_id,id) ON DELETE CASCADE
);
CREATE INDEX prospect_list_company ON prospect_list_item(organization_id,company_id);
--> statement-breakpoint
ALTER TABLE prospect_discovery ADD COLUMN sources text[] NOT NULL DEFAULT '{}';
UPDATE prospect_discovery d SET sources=ARRAY[s.spec->'sources'->>0] FROM prospect_search s
 WHERE s.id=d.search_id AND s.organization_id=d.organization_id AND jsonb_array_length(s.spec->'sources')=1;
ALTER TABLE prospect_discovery ADD COLUMN automation_note text;
CREATE TABLE prospect_assignment (
 organization_id text NOT NULL,search_id uuid NOT NULL,company_id uuid NOT NULL,
 rule text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,search_id,company_id,rule),
 FOREIGN KEY(organization_id,search_id,company_id) REFERENCES prospect_discovery(organization_id,search_id,company_id) ON DELETE CASCADE
);
