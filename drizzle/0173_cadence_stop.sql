ALTER TABLE prospect_company ADD COLUMN cadence_started_at timestamptz;
--> statement-breakpoint
-- Existing plans have no reliable creation time. Preserve them and watch new replies.
UPDATE prospect_company SET cadence_started_at=now() WHERE cadence_steps <> '[]'::jsonb;
--> statement-breakpoint
CREATE INDEX prospect_cadence_active ON prospect_company(organization_id,cadence_owner)
 WHERE cadence_started_at IS NOT NULL;
--> statement-breakpoint
CREATE FUNCTION crm_prospect_phone(raw text) RETURNS text LANGUAGE sql IMMUTABLE STRICT AS $$
 SELECT CASE WHEN btrim(raw) NOT LIKE '+%' AND length(d) IN (10,11) THEN '55'||d
             WHEN d ~ '^[1-9][0-9]{7,14}$' THEN d END
 FROM (SELECT regexp_replace(raw,'[^0-9]','','g') d) digits
$$;
--> statement-breakpoint
CREATE FUNCTION crm_cadence_stop(c prospect_company) RETURNS text LANGUAGE plpgsql STABLE AS $$
DECLARE phone_key text := crm_prospect_phone(coalesce(nullif(c.whatsapp,''),c.phone));
BEGIN
 IF c.status='discarded' THEN RETURN 'Empresa descartada'; END IF;
 IF EXISTS (SELECT 1 FROM lead l JOIN pipeline_stage s ON s.organization_id=l.organization_id AND s.id=l.stage_id
    WHERE l.organization_id=c.organization_id AND l.id=c.lead_id AND s.kind='won')
    OR EXISTS (SELECT 1 FROM lead_stage_event e WHERE e.organization_id=c.organization_id AND e.lead_id=c.lead_id
       AND NOT e.approximate AND e.to_stage_kind='won' AND e.occurred_at>=c.cadence_started_at)
 THEN RETURN 'Venda concluída'; END IF;
 IF EXISTS (SELECT 1 FROM wa_marketing_permission p WHERE p.organization_id=c.organization_id AND p.phone=phone_key AND NOT p.allowed)
 OR EXISTS (SELECT 1 FROM jsonb_array_elements(c.permissions) p WHERE p->>'allowed'='false' AND (
   (p->>'channel'='email' AND lower(btrim(p->>'destination'))=lower(btrim(c.email)) AND btrim(c.email)<>'')
   OR (p->>'channel'='whatsapp' AND crm_prospect_phone(p->>'destination')=phone_key)))
 THEN RETURN 'Permissão revogada'; END IF;
 IF c.cadence_started_at IS NULL THEN RETURN NULL; END IF;
 IF EXISTS (SELECT 1 FROM conversation t WHERE t.organization_id=c.organization_id AND t.contact_id=c.contact_id
      AND NOT t.is_test AND t.last_inbound_at>=c.cadence_started_at)
 OR EXISTS (SELECT 1 FROM prospect_outreach o JOIN wa_campaign_job j ON j.campaign_id=o.campaign_id AND j.organization_id=o.organization_id
      WHERE o.organization_id=c.organization_id AND o.company_id=c.id AND j.replied>=c.cadence_started_at)
 OR EXISTS (SELECT 1 FROM crm_mail_thread t JOIN crm_mailbox b ON b.id=t.mailbox_id
      JOIN crm_mail_message m ON m.thread_id=t.id AND m.mailbox_id=b.id
      WHERE b.organization_id=c.organization_id AND t.prospect_id=c.id AND NOT m.outgoing AND m.created_at>=c.cadence_started_at)
 THEN RETURN 'Resposta recebida'; END IF;
 RETURN NULL;
END
$$;
