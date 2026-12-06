CREATE TABLE crm_internal_comment (
  id uuid PRIMARY KEY,
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK(kind IN ('prospect','proposal')),
  record_id text NOT NULL,
  author_id text REFERENCES "user"(id) ON DELETE SET NULL,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX crm_internal_comment_record ON crm_internal_comment(organization_id,kind,record_id,created_at DESC,id);
--> statement-breakpoint
CREATE TABLE crm_mention (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  recipient_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  author_id text REFERENCES "user"(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK(kind IN ('conversation','lead','mail','prospect','proposal')),
  record_id text NOT NULL,
  note_id text NOT NULL,
  seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id,kind,record_id,note_id,recipient_id)
);
--> statement-breakpoint
CREATE INDEX crm_mention_unread ON crm_mention(organization_id,recipient_id,created_at DESC,id) WHERE seen_at IS NULL;
