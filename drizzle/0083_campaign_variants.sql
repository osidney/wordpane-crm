ALTER TABLE wa_campaign_job
  ADD COLUMN variant smallint NOT NULL DEFAULT 1 CHECK (variant BETWEEN 1 AND 5);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION wa_campaign_inbound() RETURNS trigger LANGUAGE plpgsql AS $$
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
 IF reply='equipe-'||recent.id OR (reply='quero conversar' AND EXISTS(SELECT 1 FROM wa_campaign c WHERE c.id=recent.campaign_id AND ((CASE
     WHEN recent.step = 2 THEN c.spec->'follow'
     WHEN recent.variant = 1 THEN c.spec->'first'
     ELSE c.spec->'alternatives'->(recent.variant::int - 2)->'message'
   END)->>'actions')='true')) THEN
 UPDATE conversation SET archived=false,ai_enabled=false,handoff_at=now(),handoff_reason='Resposta à campanha',assignee_id=coalesce((select next_owner from lead where id=recent.lead_id and organization_id=NEW.organization_id),assignee_id) WHERE id=NEW.conversation_id AND organization_id=NEW.organization_id;
 UPDATE lead l SET stage_id=dest.id,updated_at=now() FROM pipeline_stage dest, pipeline_stage current_stage, wa_campaign campaign
 WHERE l.id=recent.lead_id AND l.organization_id=NEW.organization_id AND campaign.id=recent.campaign_id AND dest.id=campaign.spec->>'replyStage' AND dest.organization_id=l.organization_id AND current_stage.id=l.stage_id AND current_stage.funnel_id=dest.funnel_id AND dest.kind='open' AND l.stage_id<>dest.id;
 END IF;
 END IF;
 RETURN NEW;
END $$;
