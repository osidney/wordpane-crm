CREATE TABLE sales_share (
 id uuid PRIMARY KEY, organization_id text NOT NULL REFERENCES organization ON DELETE CASCADE,
 lead_id text NOT NULL REFERENCES lead ON DELETE CASCADE, conversation_id text REFERENCES conversation ON DELETE SET NULL,
 kind text NOT NULL CHECK(kind IN ('proposal','booking')), title text NOT NULL, details text NOT NULL DEFAULT '',
 cents integer, accepted_at timestamp, accepted_name text, expires_at timestamp NOT NULL, created_at timestamp NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX sales_share_lead ON sales_share(organization_id,lead_id,created_at);
--> statement-breakpoint
ALTER TABLE scheduled_chat ADD COLUMN follow_lead text REFERENCES lead ON DELETE CASCADE;
--> statement-breakpoint
CREATE UNIQUE INDEX follow_pending ON scheduled_chat(follow_lead) WHERE status='pending' AND follow_lead IS NOT NULL;
--> statement-breakpoint
CREATE TABLE conversation_return (
 conversation_id text PRIMARY KEY REFERENCES conversation ON DELETE CASCADE,
 organization_id text NOT NULL REFERENCES organization ON DELETE CASCADE,
 user_id text NOT NULL REFERENCES "user" ON DELETE CASCADE, due timestamp NOT NULL
);
--> statement-breakpoint
CREATE FUNCTION wake_sales_conversation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE conversation_return SET due=least(due,now()) WHERE conversation_id=NEW.conversation_id AND organization_id=NEW.organization_id;
 UPDATE scheduled_chat SET status='cancelled',detail='O cliente respondeu.' WHERE conversation_id=NEW.conversation_id AND organization_id=NEW.organization_id AND follow_lead IS NOT NULL AND status='pending';
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER inbound_sales_return AFTER INSERT ON message FOR EACH ROW WHEN (NEW.direction='in') EXECUTE FUNCTION wake_sales_conversation();
--> statement-breakpoint
CREATE FUNCTION stop_stage_followup() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE scheduled_chat SET status='cancelled',detail='A oferta mudou de etapa.' WHERE follow_lead=NEW.id AND organization_id=NEW.organization_id AND status='pending';
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER stage_sales_return AFTER UPDATE OF stage_id ON lead FOR EACH ROW WHEN (OLD.stage_id IS DISTINCT FROM NEW.stage_id) EXECUTE FUNCTION stop_stage_followup();
--> statement-breakpoint
CREATE FUNCTION send_booked_share() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO scheduled_chat(id,organization_id,conversation_id,recipient,channel,body,due)
 SELECT 'meet-share-'||s.id,s.organization_id,c.id,p.name,c.channel,'Reunião confirmada: '||s.title||E'\n'||to_char(NEW.scheduled_at AT TIME ZONE 'UTC' AT TIME ZONE coalesce(cfg.timezone,'America/Sao_Paulo'),'DD/MM/YYYY HH24:MI')||' ('||coalesce(cfg.timezone,'America/Sao_Paulo')||')'||E'\n'||NEW.meeting_link,now()
 FROM sales_share s JOIN conversation c ON c.id=s.conversation_id AND c.organization_id=s.organization_id
 JOIN contact p ON p.id=c.contact_id LEFT JOIN calendar_settings cfg ON cfg.organization_id=s.organization_id
 WHERE NEW.id='shared-'||s.id AND s.organization_id=NEW.organization_id AND s.kind='booking' ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER booked_share_message AFTER UPDATE OF meeting_link ON booking FOR EACH ROW WHEN (NEW.meeting_link IS NOT NULL AND OLD.meeting_link IS NULL) EXECUTE FUNCTION send_booked_share();
--> statement-breakpoint
CREATE TABLE email_handoff (
 organization_id text NOT NULL REFERENCES organization ON DELETE CASCADE, mailbox text NOT NULL, thread text NOT NULL,
 summary text NOT NULL, PRIMARY KEY(organization_id,mailbox,thread)
);
