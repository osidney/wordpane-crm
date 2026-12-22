CREATE TABLE commerce_rules (
 organization_id text PRIMARY KEY REFERENCES organization(id) ON DELETE CASCADE,
 auto_from timestamptz, environment text CHECK(environment IN ('sandbox','production')),
 reminders int[] NOT NULL DEFAULT '{}'
);
--> statement-breakpoint
CREATE TABLE commerce_order (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text, organization_id text NOT NULL,
 contract_id text NOT NULL, environment text NOT NULL CHECK(environment IN ('sandbox','production')),
 part text NOT NULL CHECK(part IN ('setup','service')), recurring boolean NOT NULL,
 amount int NOT NULL CHECK(amount>0), due date NOT NULL, customer text, provider_id text,
 state text NOT NULL DEFAULT 'creating', note text, next_sync timestamptz NOT NULL DEFAULT now()+interval '10 minutes',
 FOREIGN KEY(organization_id,contract_id) REFERENCES commerce_contract(organization_id,id) ON DELETE CASCADE,
 UNIQUE(organization_id,contract_id,part,environment), UNIQUE(organization_id,id,environment),
 UNIQUE(organization_id,environment,provider_id)
);
--> statement-breakpoint
CREATE INDEX commerce_sync_queue ON commerce_order(organization_id,next_sync);
--> statement-breakpoint
CREATE TABLE commerce_bill (
 organization_id text NOT NULL, environment text NOT NULL, order_id text NOT NULL,
 payment_id text NOT NULL, amount int NOT NULL, due date NOT NULL, status text NOT NULL, url text,
 PRIMARY KEY(organization_id,environment,payment_id),
 FOREIGN KEY(organization_id,order_id,environment) REFERENCES commerce_order(organization_id,id,environment) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE commerce_job (
 organization_id text NOT NULL, contract_id text NOT NULL, job text NOT NULL,
 PRIMARY KEY(organization_id,contract_id,job),
 FOREIGN KEY(organization_id,contract_id) REFERENCES commerce_contract(organization_id,id) ON DELETE CASCADE
);
