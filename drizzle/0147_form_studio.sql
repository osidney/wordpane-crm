ALTER TABLE form_hook ADD COLUMN draft jsonb, ADD COLUMN published jsonb, ADD COLUMN views integer NOT NULL DEFAULT 0, ADD COLUMN revision integer NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE TABLE form_answer (
 id text PRIMARY KEY,
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 hook_id text NOT NULL REFERENCES form_hook(id) ON DELETE CASCADE,
 content jsonb NOT NULL,
 fingerprint text NOT NULL,
 lead_id text REFERENCES lead(id) ON DELETE SET NULL,
 created_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX form_answer_recent ON form_answer(organization_id,hook_id,created_at);
