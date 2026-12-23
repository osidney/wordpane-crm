CREATE TABLE reply_signature_default (
 organization_id text PRIMARY KEY REFERENCES organization(id) ON DELETE CASCADE,
 model text NOT NULL CHECK (model IN ('off','name','first','team','business','formal'))
);
--> statement-breakpoint
CREATE TABLE reply_signature_choice (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 conversation_id text NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
 user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
 model text NOT NULL CHECK (model IN ('off','name','first','team','business','formal')),
 PRIMARY KEY (organization_id, conversation_id, user_id)
);
