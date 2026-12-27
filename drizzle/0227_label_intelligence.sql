alter table crm_label
 add column if not exists block_campaigns boolean not null default false,
 add column human_only boolean not null default false,
 add column guidance text not null default '',
 add column ai_mode text not null default 'manual' check(ai_mode in ('manual','assisted','auto')),
 add column ttl_days int not null default 0 check(ttl_days between 0 and 3650),
 add column apply_team uuid,
 add column dynamic_kind text not null default '',
 add column threshold int not null default 0,
 add column exclusive_group boolean not null default false,
 add column evaluated_at timestamptz;
alter table crm_contact_label add column origin text not null default 'existing', add column expires_at timestamptz;
create index crm_label_due on crm_contact_label(organization_id,expires_at) where expires_at is not null;
create index crm_label_org_date on crm_label_history(organization_id,created_at desc);
create table crm_label_review(
 organization_id text not null, contact_id text not null references contact(id) on delete cascade,
 message_id text not null references message(id) on delete cascade, label_id uuid not null,
 state text not null check(state in ('pending','accepted','dismissed','auto')),
 created_at timestamptz default now() not null, primary key(organization_id,message_id,label_id),
 foreign key(organization_id,label_id) references crm_label on delete cascade
);
create unique index crm_label_review_pending on crm_label_review(organization_id,contact_id,label_id) where state='pending';
create table crm_label_inference(
 organization_id text not null references organization(id) on delete cascade, contact_id text not null references contact(id) on delete cascade,
 message_id text not null references message(id) on delete cascade, queued_at timestamptz not null default now(),
 state text not null default 'queued', primary key(organization_id,contact_id)
);
create function crm_queue_label_inference() returns trigger language plpgsql as $$
begin
 if new.direction='in' and new.type='text' and new.text is not null and exists(
   select 1 from crm_label where organization_id=new.organization_id and ai_mode<>'manual' and not archived
 ) then
  insert into crm_label_inference(organization_id,contact_id,message_id)
  select v.organization_id,v.contact_id,new.id from conversation v join contact c on c.id=v.contact_id and c.organization_id=v.organization_id
   where v.organization_id=new.organization_id and v.id=new.conversation_id and not v.is_test and not coalesce(v.crm_confidential,false)
    and c.archived_at is null and not c.ai_paused and coalesce(c.wa_identity,'') not like '%@g.us'
  on conflict(organization_id,contact_id) do update set message_id=excluded.message_id,queued_at=now(),state='queued';
 end if;
 return new;
end $$;
create trigger crm_label_classify after insert on message for each row execute function crm_queue_label_inference();

create or replace function crm_apply_label(org text,ct text,lab uuid,adding boolean,actor_name text) returns boolean language plpgsql as $$
declare target crm_label%rowtype; other uuid;
begin
 if not exists(select 1 from contact where organization_id=org and id=ct) then return false; end if;
 if (actor_name like 'workflow:%' or actor_name like 'rule:%') and exists(select 1 from crm_label where organization_id=org and id=lab and (apply_team is not null or dynamic_kind<>'' or (not adding and (human_only or block_campaigns)))) then return false;end if;
 if adding then
  select * into target from crm_label where organization_id=org and id=lab and not archived;
  if not found then return false; end if;
  if not (target.block_campaigns or target.human_only or target.apply_team is not null) and exists(select 1 from crm_label where organization_id=org and category=target.category and exclusive_group and not archived) then
   perform pg_advisory_xact_lock(hashtextextended('labels:'||org||':'||ct,0));
   for other in select x.label_id from crm_contact_label x join crm_label l on l.organization_id=x.organization_id and l.id=x.label_id
     where x.organization_id=org and x.contact_id=ct and l.category=target.category and l.id<>lab and not l.archived and not l.block_campaigns and not l.human_only and l.apply_team is null
   loop
     perform crm_apply_label(org,ct,other,false,'exclusive:'||lab);
   end loop;
  end if;
  insert into crm_contact_label(organization_id,contact_id,label_id,origin,expires_at)
   values(org,ct,lab,actor_name,case when target.ttl_days>0 then now()+make_interval(days=>target.ttl_days) end)
   on conflict do nothing;
 else
  delete from crm_contact_label where organization_id=org and contact_id=ct and label_id=lab;
 end if;
 if not found then return false; end if;
 insert into crm_label_history(organization_id,contact_id,label_id,added,actor) values(org,ct,lab,adding,actor_name);
 if adding then
   update crm_label_review set state='accepted' where organization_id=org and contact_id=ct and label_id=lab and state='pending';
 end if;
 return true;
end $$;

create function crm_label_candidates(org text,kind_name text,n int)
 returns table(ct text) language sql stable as $$
 with params as (select (now() at time zone 'America/Sao_Paulo')::date as today),
 matches as (
 select l.contact_id from lead l join pipeline_stage s on s.organization_id=l.organization_id and s.id=l.stage_id
 where l.organization_id=org and l.removed_from_funnel_at is null and (
 (kind_name='risk' and s.kind='open' and coalesce(l.last_activity_at,l.created_at)<now()-make_interval(days=>n))
 or (kind_name='hot' and s.kind='open' and l.priority='alta' and l.last_activity_at>=now()-make_interval(days=>n)))
 union all
 select l.contact_id from lead l join pipeline_stage s on s.organization_id=l.organization_id and s.id=l.stage_id
 where kind_name='vip' and l.organization_id=org and s.kind='won' and l.removed_from_funnel_at is null and l.currency='BRL'
 group by l.contact_id having sum(l.amount_cents)>=n::bigint*100
 union all
 select v.contact_id from conversation v where kind_name='inactive' and v.organization_id=org and not v.is_test
 group by v.contact_id having max(v.last_message_at)<now()-make_interval(days=>n)
 union all
 select p.contact_id from crm_proposal p,params where p.organization_id=org and p.status='published' and
 ((kind_name='proposal' and p.created_at<now()-make_interval(days=>n) and (p.valid_until is null or p.valid_until>=today))
 or (kind_name='expired' and p.valid_until<today))
 union all
 select c.contact_id from commerce_contract c,params where c.organization_id=org and c.state='active'
 and c.starts_on<=today and (c.ends_on is null or c.ends_on>=today) and
 (kind_name='active' or (kind_name='renewal' and c.ends_on<=today+n))
 union all
 select v.contact_id from asaas_charge a join conversation v on v.organization_id=a.organization_id and v.id=a.conversation_id,params
 where a.organization_id=org and kind_name='overdue' and not v.is_test and a.create_state='ready' and a.payment_confirmed_at is null
 and (a.payment_status in ('OVERDUE','DUNNING_REQUESTED') or (a.payment_status='PENDING' and a.due_date<today::text))
 union all
 select m.contact_id from academy_progress p join customer_portal_member m on m.organization_id=p.organization_id and m.id=p.member_id
 where p.organization_id=org and kind_name='student' and m.active and not exists(
  select 1 from academy_certificate a where a.organization_id=p.organization_id and a.member_id=p.member_id and a.course_id=p.course_id)
 group by m.contact_id,p.course_id,p.member_id having max(p.updated_at)<now()-make_interval(days=>n) and not bool_and(p.done)
 union all
 select m.contact_id from academy_certificate a join customer_portal_member m on m.organization_id=a.organization_id and m.id=a.member_id
 where a.organization_id=org and kind_name='graduate' and m.active
 )
 select distinct c.id from matches join contact c on c.organization_id=org and c.id=matches.contact_id
 where c.archived_at is null and coalesce(c.wa_identity,'') not like '%@g.us'
 and (not exists(select 1 from conversation v where v.organization_id=org and v.contact_id=c.id and v.is_test)
 or exists(select 1 from conversation v where v.organization_id=org and v.contact_id=c.id and not v.is_test))
$$;

create function crm_refresh_labels(org text,only_label uuid default null) returns int language plpgsql as $$
declare l record; pair record; changes int:=0;
begin
 if not pg_try_advisory_xact_lock(hashtextextended('refresh-labels:'||org,0)) then return 0;end if;
 for pair in select contact_id,label_id from crm_contact_label where organization_id=org and expires_at<=now() limit 500 for update skip locked loop
   if crm_apply_label(org,pair.contact_id,pair.label_id,false,'expiry:timer') then changes:=changes+1;end if;
 end loop;
 for l in select * from crm_label where organization_id=org and not archived and dynamic_kind<>'' and
 (id=only_label or (only_label is null and (evaluated_at is null or evaluated_at<now()-interval '10 minutes'))) order by evaluated_at nulls first limit 5 for update loop
  for pair in with candidates as materialized(select ct from crm_label_candidates(org,l.dynamic_kind,l.threshold)),
   assigned as materialized(select contact_id,origin from crm_contact_label where organization_id=org and label_id=l.id)
   select coalesce(ct,contact_id) as person,ct is not null as adding from candidates full join assigned on contact_id=ct
   where contact_id is null or (ct is null and origin like 'dynamic:%') limit 501 loop
   if crm_apply_label(org,pair.person,l.id,pair.adding,'dynamic:'||l.dynamic_kind) then changes:=changes+1;end if;
  end loop;
  update crm_label set evaluated_at=case when changes<500 then now() end where organization_id=org and id=l.id;
 end loop;
 return changes;
end $$;

create function crm_labels_human(org text,cv text) returns boolean language sql stable as $$
 select exists(select 1 from conversation v join crm_contact_label x on x.organization_id=v.organization_id and x.contact_id=v.contact_id
 join crm_label l on l.organization_id=x.organization_id and l.id=x.label_id
 where v.organization_id=org and v.id=cv and l.human_only and not l.archived)
$$;

create function crm_merge_labels(org text,src uuid,dst uuid,who text) returns boolean language plpgsql as $$
declare item record;
begin
 perform 1 from crm_label where organization_id=org and id in (src,dst) order by id for update;
 if (select count(*) from crm_label where organization_id=org and id in (src,dst) and not archived and not human_only and not block_campaigns and apply_team is null
 and ai_mode='manual' and dynamic_kind='' and ttl_days=0 and guidance='' and not exists(select 1 from crm_label other where other.organization_id=org and other.category=crm_label.category and other.exclusive_group and not other.archived))<>2
 or exists(select 1 from crm_label_rule where organization_id=org and label_id in (src,dst))
 or exists(select 1 from crm_label_workflow where organization_id=org and (config::text like '%'||src::text||'%' or config::text like '%'||dst::text||'%'))
 or exists(select 1 from followup_rule where organization_id=org and label_id in (src,dst))
 or exists(select 1 from wa_campaign where organization_id=org and spec::jsonb#>>'{filters,label}' in(src::text,dst::text))
 or exists(select 1 from ai_voice_settings where organization_id=org and settings->>'labelId' in(src::text,dst::text))
 or exists(select 1 from crm_label_segment where organization_id=org and not archived and (included||excluded)&&array[src,dst])
 then return false;end if;
 for item in select contact_id from crm_contact_label where organization_id=org and label_id=src order by contact_id loop
  perform crm_apply_label(org,item.contact_id,dst,true,'merge:'||who);
  perform crm_apply_label(org,item.contact_id,src,false,'merge:'||who);
 end loop;
 with moved as (insert into crm_record_label(organization_id,record_kind,record_id,label_id)
 select org,record_kind,record_id,dst from crm_record_label where organization_id=org and label_id=src on conflict do nothing returning *)
 insert into crm_record_label_history select org,record_kind,record_id,dst,true,'merge:'||who,now() from moved;
 with gone as (delete from crm_record_label where organization_id=org and label_id=src returning *)
 insert into crm_record_label_history select org,record_kind,record_id,src,false,'merge:'||who,now() from gone;
 update crm_label_view set labels=array(select distinct unnest(array_replace(labels,src,dst))) where organization_id=org and src=any(labels);
 update crm_label set archived=true where organization_id=org and id=src;
 return true;
end $$;

create or replace function crm_event_label() returns trigger language plpgsql as $$
declare org text:=new.organization_id; ct text; body text:=''; ev text:=tg_argv[0]; rule record; task_id uuid;
begin
 if not exists(select 1 from crm_label_rule where organization_id=org and event=ev) then return new; end if;
 case ev
 when 'instagram' then
  if new.kind<>'comment' or new.lead_id is null or (tg_op='UPDATE' and old.lead_id is not distinct from new.lead_id) then return new;end if;
  select contact_id into ct from lead where organization_id=org and id=new.lead_id;
  body:=new.text;
 when 'message' then
  if new.direction<>'in' or new.type<>'text' then return new;end if;
  select contact_id into ct from conversation where organization_id=org and id=new.conversation_id and not is_test and not coalesce(crm_confidential,false);
  body:=new.text;
 when 'won' then
  if not exists(select 1 from pipeline_stage where organization_id=org and id=new.stage_id and kind='won') or (tg_op='UPDATE' and old.stage_id=new.stage_id) then return new;end if;
  ct:=new.contact_id;
 when 'prospect' then
  if new.contact_id is null or (tg_op='UPDATE' and old.contact_id is not distinct from new.contact_id) then return new;end if;
  ct:=new.contact_id;
 when 'paid' then
  if new.payment_confirmed_at is null or (tg_op='UPDATE' and old.payment_confirmed_at is not null) then return new;end if;
  select contact_id into ct from conversation where organization_id=org and id=new.conversation_id and not is_test and not coalesce(crm_confidential,false);
 when 'course' then
  select contact_id into ct from customer_portal_member where organization_id=org and id=new.member_id and active;
 end case;
 if not exists(select 1 from contact where organization_id=org and id=ct and archived_at is null and coalesce(wa_identity,'') not like '%@g.us') then return new;end if;
 for rule in select r.*,l.name,l.category from crm_label_rule r join crm_label l on l.organization_id=r.organization_id and l.id=r.label_id
 join member m on m.organization_id=r.organization_id and m.id=r.owner_id and m.role in ('owner','admin') and (m.role='owner' or m.crm_policy is null)
 where r.organization_id=org and r.event=ev and not l.archived and
 (cardinality(r.terms)=0 or exists(select 1 from unnest(r.terms) term where strpos(lower(body),lower(term))>0)) order by r.label_id,r.id loop
  if crm_apply_label(org,ct,rule.label_id,not rule.remove,'rule:'||ev) and rule.hours>0 then
   task_id:=gen_random_uuid();
   insert into crm_task(organization_id,creator_id,assignee_id,participant_ids,title,due_at,links,request_id,request_hash)
   values(org,rule.owner_id,rule.owner_id,array[]::text[],'Acompanhar · '||rule.name,now()+make_interval(hours=>rule.hours),jsonb_build_array(jsonb_build_object('kind','contact','id',ct)),task_id,repeat('0',64));
  end if;
 end loop;
 return new;
exception when others then
 raise warning 'Falha na automação de etiquetas (%) %',ev,sqlstate;
 return new;
end $$;
