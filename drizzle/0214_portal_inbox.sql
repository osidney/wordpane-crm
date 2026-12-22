ALTER TABLE customer_portal_request ADD COLUMN assignee_id text REFERENCES member(id) ON DELETE SET NULL;
--> statement-breakpoint
CREATE TABLE customer_portal_seen (
 organization_id text NOT NULL,
 request_id uuid NOT NULL,
 member_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
 message_id uuid NOT NULL,
 PRIMARY KEY(organization_id,request_id,member_id),
 FOREIGN KEY(organization_id,request_id) REFERENCES customer_portal_request(organization_id,id) ON DELETE CASCADE
);
