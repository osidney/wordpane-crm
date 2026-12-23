CREATE TABLE reply_signature_template (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 owner_id text REFERENCES "user"(id) ON DELETE CASCADE,
 title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 60),
 body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 400),
 PRIMARY KEY (organization_id, id)
);
--> statement-breakpoint
ALTER TABLE reply_signature_default ADD COLUMN custom_id uuid,
 ADD FOREIGN KEY (organization_id, custom_id) REFERENCES reply_signature_template(organization_id,id) ON DELETE SET NULL (custom_id);
--> statement-breakpoint
ALTER TABLE reply_signature_choice ADD COLUMN custom_id uuid,
 ADD FOREIGN KEY (organization_id, custom_id) REFERENCES reply_signature_template(organization_id,id) ON DELETE SET NULL (custom_id);
