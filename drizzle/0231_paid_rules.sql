create table marketing_paid_rule (
 organization_id text not null references organization(id) on delete cascade,
 id uuid not null default gen_random_uuid(),owner_id text not null,
 config jsonb not null,active boolean not null default true,
 revision integer not null default 1,starts_at timestamptz not null default now(),
 primary key(organization_id,id)
);
create unique index paid_rule_active on marketing_paid_rule(organization_id,(config->>'provider'),(config->>'account'),(config->>'campaign'),(config->>'scope'),(config->>'target')) where active;
create table marketing_paid_job (
 organization_id text not null references organization(id) on delete cascade,
 lead_id text not null references lead(id) on delete cascade,stage_id text not null,
 id uuid not null default gen_random_uuid(), created_at timestamptz not null default now(),
 state text not null default 'pending' check(state in ('pending','done','skipped','error')),
 rule_id uuid,summary text not null default '',
 primary key(organization_id,lead_id)
);
create index paid_job_queue on marketing_paid_job(created_at) where state='pending';
create index paid_job_history on marketing_paid_job(organization_id,created_at desc);
--> statement-breakpoint
-- Apenas a entrada do lead. Uma nova interação não deve reabrir uma venda antiga.
create function marketing_enqueue_paid() returns trigger language plpgsql as $$
declare ct text;
begin
 if not exists(select 1 from marketing_paid_rule where organization_id=new.organization_id and active) then return new; end if;
 if tg_table_name='ad_attribution' then
  if lower(new.source_type) is distinct from 'ad' or new.source_id is null then return new; end if;
 end if;
 ct:=new.contact_id;
 insert into marketing_paid_job(organization_id,lead_id,stage_id)
 select l.organization_id,l.id,l.stage_id from lead l
 join pipeline_stage st on st.id=l.stage_id and st.organization_id=l.organization_id and st.kind='open'
 where l.organization_id=new.organization_id and l.contact_id=ct and l.removed_from_funnel_at is null
 and l.created_at>=(now() at time zone 'UTC')-interval '5 minutes'
 and exists(select from marketing_paid_rule r where r.organization_id=l.organization_id and r.active and r.starts_at<=l.created_at at time zone 'UTC')
 and (l.ad_origin ?| array['utm_campaign','utm_content'] or exists(select from ad_attribution a
 where a.organization_id=l.organization_id and a.contact_id=ct and lower(a.source_type)='ad' and a.source_id is not null
 and a.created_at between l.created_at-interval '5 minutes' and l.created_at+interval '5 minutes'))
 on conflict do nothing;
 return new;
end $$;
--> statement-breakpoint
create trigger marketing_paid_lead after insert or update of ad_origin on lead for each row execute function marketing_enqueue_paid();
create trigger marketing_paid_ad after insert on ad_attribution for each row execute function marketing_enqueue_paid();
