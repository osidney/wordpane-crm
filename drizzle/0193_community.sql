CREATE TABLE marketing_review_monitor (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 key_id text NOT NULL,
 account_id text NOT NULL,
 PRIMARY KEY (organization_id,account_id)
);
