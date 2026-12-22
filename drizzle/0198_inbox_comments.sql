CREATE TABLE inbox_comment (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 source text NOT NULL, account_id text NOT NULL, post text NOT NULL, comment_id text NOT NULL,
 parent text NOT NULL DEFAULT '', item jsonb NOT NULL, hidden boolean NOT NULL DEFAULT false, caption text, observed_at timestamptz NOT NULL DEFAULT now(),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (organization_id,source,account_id,post,comment_id)
);
--> statement-breakpoint
CREATE INDEX inbox_comment_recent ON inbox_comment(organization_id,source,account_id,created_at DESC);
--> statement-breakpoint
-- Empty post is the account feed. Non-empty parent selects a paged reply thread.
CREATE TABLE inbox_comment_scan (
 organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
 source text NOT NULL, account_id text NOT NULL, post text NOT NULL DEFAULT '', parent text NOT NULL DEFAULT '',
 caption text, expected integer NOT NULL DEFAULT 0, received integer NOT NULL DEFAULT 0,
 page_cursor text NOT NULL DEFAULT '', due timestamptz NOT NULL DEFAULT now(), failures integer NOT NULL DEFAULT 0,
 PRIMARY KEY (organization_id,source,account_id,post,parent)
);
--> statement-breakpoint
CREATE INDEX inbox_comment_due ON inbox_comment_scan(organization_id,source,account_id,due);
