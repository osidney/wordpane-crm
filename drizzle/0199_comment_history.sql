ALTER TABLE instagram_automation_event
 ADD COLUMN public_reply_origin text CHECK(public_reply_origin IN ('automation','instagram')),
 ADD COLUMN public_replied_at timestamptz,
 ADD COLUMN private_reply_text text;
--> statement-breakpoint
ALTER TABLE inbox_comment ADD COLUMN owner_reply jsonb;
--> statement-breakpoint
CREATE INDEX inbox_comment_owner_reply ON inbox_comment(organization_id,source,account_id,post,parent) WHERE owner_reply IS NOT NULL;
