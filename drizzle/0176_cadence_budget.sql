ALTER TABLE prospect_cadence_execution
 ADD COLUMN estimated_cents integer CHECK(estimated_cents>=0),
 ADD COLUMN final_cents integer CHECK(final_cents>=0);
--> statement-breakpoint
CREATE TABLE prospect_cadence_budget (
 organization_id text PRIMARY KEY REFERENCES organization ON DELETE CASCADE,
 revision integer NOT NULL DEFAULT 1,
 whatsapp integer CHECK(whatsapp>=0),
 email integer CHECK(email>=0),
 "call" integer CHECK("call">=0),
 ceiling integer CHECK(ceiling>=0)
);
--> statement-breakpoint
CREATE FUNCTION crm_cadence_delivery(e prospect_cadence_execution) RETURNS text LANGUAGE sql STABLE AS $$
 SELECT coalesce(case e.channel
 when 'whatsapp' then (
 select case when j.replied is not null then 'replied'
 when m.status in ('failed','read','delivered') then m.status::text
 when j.state='pending' then 'queued' else j.state::text end
 from wa_campaign_job j left join message m on m.organization_id=j.organization_id and m.id=j.message_id
 where j.organization_id=e.organization_id and j.campaign_id=e.id and j.prospect_cadence and j.step=1 limit 1)
 when 'email' then (
 select m.state::text from crm_mail_message m join crm_mailbox b on b.id=m.mailbox_id
 where b.organization_id=e.organization_id and m.id=e.id::text and m.prospect_cadence)
 when 'call' then 'manual' end,'unknown')
$$;
