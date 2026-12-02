CREATE TABLE clientfence_connection (
 organization_id text PRIMARY KEY REFERENCES organization(id) ON DELETE CASCADE,
 base_url text NOT NULL, api_key jsonb NOT NULL, enabled boolean NOT NULL DEFAULT false,
 document_field text NOT NULL DEFAULT '', revision text NOT NULL
);
--> statement-breakpoint
CREATE TABLE clientfence_link (
 contact_id text PRIMARY KEY REFERENCES contact(id) ON DELETE CASCADE,
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 base_url text NOT NULL, client_id integer NOT NULL
);
