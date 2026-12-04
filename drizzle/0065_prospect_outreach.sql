CREATE TABLE prospect_policy (
 organization_id text PRIMARY KEY REFERENCES organization ON DELETE CASCADE,
 sender text NOT NULL DEFAULT '', template_id text NOT NULL DEFAULT '', enabled boolean NOT NULL DEFAULT false
);
--> statement-breakpoint
CREATE TABLE prospect_outreach (
 id uuid PRIMARY KEY, organization_id text NOT NULL REFERENCES organization ON DELETE CASCADE,
 company_id uuid NOT NULL REFERENCES prospect_company ON DELETE CASCADE, search_id uuid REFERENCES prospect_search ON DELETE SET NULL,
 service text NOT NULL, mode text NOT NULL CHECK(mode IN ('task','review','auto')), state text NOT NULL,
 owner_id text REFERENCES member ON DELETE SET NULL, due timestamptz, summary text NOT NULL DEFAULT '',
 fit text CHECK(fit IN ('high','medium','low')),fit_reason text NOT NULL DEFAULT '',
 evidence jsonb NOT NULL DEFAULT '[]', draft text NOT NULL DEFAULT '', reason text NOT NULL DEFAULT '',
 campaign_id uuid UNIQUE REFERENCES wa_campaign ON DELETE SET NULL,
 updated_at timestamptz NOT NULL DEFAULT now(), revision int NOT NULL DEFAULT 0,
 UNIQUE(organization_id,company_id)
);
--> statement-breakpoint
CREATE INDEX prospect_outreach_work ON prospect_outreach(state,updated_at) WHERE state IN ('pending','generating','deferred','ready');
--> statement-breakpoint
CREATE FUNCTION prospect_outreach_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE item prospect_outreach;
BEGIN
 IF NEW.state IS NOT DISTINCT FROM OLD.state AND NEW.replied IS NOT DISTINCT FROM OLD.replied THEN RETURN NEW; END IF;
 UPDATE prospect_outreach SET state=CASE WHEN NEW.replied IS NOT NULL THEN 'replied' WHEN NEW.state='sent' THEN 'sent' ELSE 'blocked' END,
 reason=coalesce(NEW.detail,''), updated_at=now(), due=CASE WHEN NEW.replied IS NOT NULL THEN now() ELSE due END
 WHERE organization_id=NEW.organization_id AND campaign_id=NEW.campaign_id AND NEW.step=1 AND (NEW.replied IS NOT NULL OR NEW.state IN ('sent','uncertain','skipped','failed'))
 RETURNING * INTO item;
 IF item.id IS NOT NULL AND NEW.replied IS NOT NULL AND OLD.replied IS NULL THEN
 UPDATE conversation SET archived=false, assignee_id=coalesce(assignee_id,item.owner_id)
 WHERE id=NEW.conversation_id AND organization_id=NEW.organization_id;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER prospect_outreach_result AFTER UPDATE OF state,replied ON wa_campaign_job FOR EACH ROW EXECUTE FUNCTION prospect_outreach_receipt();
