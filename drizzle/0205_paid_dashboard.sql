CREATE TABLE marketing_target (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 currency text NOT NULL, provider text NOT NULL, account_id text NOT NULL,
 days integer NOT NULL CHECK(days IN (7,30,90)),
 budget numeric(18,2) NOT NULL, sales integer NOT NULL, revenue numeric(18,2) NOT NULL,
 PRIMARY KEY(organization_id,currency,provider,account_id,days)
);
--> statement-breakpoint
CREATE TABLE marketing_click_segment (
 organization_id text NOT NULL, provider text NOT NULL, account_id text NOT NULL, day date NOT NULL,
 dimension text NOT NULL CHECK(dimension IN ('dispositivo','regiao')), label text NOT NULL,
 clicks bigint NOT NULL CHECK(clicks >= 0),
 PRIMARY KEY(organization_id,provider,account_id,day,dimension,label),
 FOREIGN KEY(organization_id,provider,account_id) REFERENCES marketing_account ON DELETE CASCADE
);
