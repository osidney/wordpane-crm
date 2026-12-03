CREATE TABLE wa_campaign (
 id uuid PRIMARY KEY, organization_id text NOT NULL REFERENCES organization ON DELETE CASCADE,
 name text NOT NULL, spec jsonb NOT NULL, state text NOT NULL DEFAULT 'draft', due timestamptz,
 sender_ref text, created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE wa_campaign_job (
 id uuid PRIMARY KEY, organization_id text NOT NULL REFERENCES organization ON DELETE CASCADE,
 campaign_id uuid NOT NULL REFERENCES wa_campaign ON DELETE CASCADE, contact_id text REFERENCES contact ON DELETE SET NULL,
 phone text NOT NULL, name text NOT NULL, lead_id text REFERENCES lead ON DELETE SET NULL, conversation_id text REFERENCES conversation ON DELETE SET NULL,
 step int NOT NULL, state text NOT NULL DEFAULT 'pending', due timestamptz NOT NULL,
 claimed timestamptz, sent timestamptz, replied timestamptz, message_id text REFERENCES message ON DELETE SET NULL, detail text,
 UNIQUE(campaign_id,phone,step)
);
--> statement-breakpoint
CREATE INDEX wa_campaign_due ON wa_campaign_job(due) WHERE state='pending';
--> statement-breakpoint
CREATE INDEX wa_campaign_conversation ON wa_campaign_job(organization_id,conversation_id,sent);
--> statement-breakpoint
CREATE TABLE wa_marketing_permission (
 organization_id text NOT NULL REFERENCES organization ON DELETE CASCADE, phone text NOT NULL, allowed boolean NOT NULL,
 source text NOT NULL, changed_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(organization_id,phone)
);
--> statement-breakpoint
CREATE TABLE wa_campaign_segment (
 id uuid PRIMARY KEY, organization_id text NOT NULL REFERENCES organization ON DELETE CASCADE, name text NOT NULL, filters jsonb NOT NULL, UNIQUE(organization_id,name)
);
--> statement-breakpoint
CREATE FUNCTION wa_campaign_inbound() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE dest text; recent wa_campaign_job; reply text:=lower(trim(coalesce(NEW.text,'')));
BEGIN
 SELECT regexp_replace(p.phone,'[^0-9]','','g') INTO dest FROM conversation c JOIN contact p ON p.id=c.contact_id WHERE c.id=NEW.conversation_id AND c.organization_id=NEW.organization_id AND c.channel='whatsapp' AND NOT c.is_test;
 IF dest IS NULL OR dest='' THEN RETURN NEW; END IF;
 IF reply IN ('sair','parar','descadastrar','stop') THEN
 INSERT INTO wa_marketing_permission(organization_id,phone,allowed,source) VALUES(NEW.organization_id,dest,false,'Descadastro pelo WhatsApp') ON CONFLICT(organization_id,phone) DO UPDATE SET allowed=false,source=excluded.source,changed_at=now();
 UPDATE wa_campaign_job SET state='skipped',detail='Descadastro pelo WhatsApp' WHERE organization_id=NEW.organization_id AND phone=dest AND state='pending';
 END IF;
 UPDATE wa_campaign_job SET state='skipped',detail='Cliente respondeu à campanha' WHERE organization_id=NEW.organization_id AND conversation_id=NEW.conversation_id AND step=2 AND state='pending';
 SELECT * INTO recent FROM wa_campaign_job WHERE organization_id=NEW.organization_id AND conversation_id=NEW.conversation_id AND state='sent' AND sent>=now()-interval '7 days' AND sent<=NEW.created_at ORDER BY sent DESC LIMIT 1;
 IF FOUND THEN
 UPDATE wa_campaign_job SET replied=coalesce(replied,now()) WHERE id=recent.id;
 IF reply='equipe-'||recent.id OR (reply='quero conversar' AND EXISTS(SELECT 1 FROM wa_campaign c WHERE c.id=recent.campaign_id AND (c.spec->(CASE WHEN recent.step=1 THEN 'first' ELSE 'follow' END)->>'actions')='true')) THEN
 UPDATE conversation SET archived=false,ai_enabled=false,handoff_at=now(),handoff_reason='Resposta à campanha',assignee_id=coalesce((select next_owner from lead where id=recent.lead_id and organization_id=NEW.organization_id),assignee_id) WHERE id=NEW.conversation_id AND organization_id=NEW.organization_id;
 UPDATE lead l SET stage_id=dest.id,updated_at=now() FROM pipeline_stage dest, pipeline_stage current_stage, wa_campaign campaign
 WHERE l.id=recent.lead_id AND l.organization_id=NEW.organization_id AND campaign.id=recent.campaign_id AND dest.id=campaign.spec->>'replyStage' AND dest.organization_id=l.organization_id AND current_stage.id=l.stage_id AND current_stage.funnel_id=dest.funnel_id AND dest.kind='open' AND l.stage_id<>dest.id;
 END IF;
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER wa_campaign_response AFTER INSERT ON message FOR EACH ROW WHEN(NEW.direction='in') EXECUTE FUNCTION wa_campaign_inbound();
--> statement-breakpoint
CREATE TABLE wa_campaign_model (
 organization_id text NOT NULL REFERENCES organization ON DELETE CASCADE,account text NOT NULL,id text NOT NULL,
 name text NOT NULL,language text NOT NULL,body text NOT NULL,cards jsonb NOT NULL,PRIMARY KEY(organization_id,account,id)
);
