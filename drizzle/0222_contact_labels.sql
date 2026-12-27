create table crm_label (
 organization_id text not null references organization(id) on delete cascade,
 id uuid not null default gen_random_uuid(), name text not null, category text not null, color int not null check(color between 0 and 7),
 archived boolean not null default false, primary key(organization_id,id)
);
create unique index crm_label_name on crm_label(organization_id,lower(name));
create table crm_contact_label (
 organization_id text not null,contact_id text not null references contact(id) on delete cascade,
 label_id uuid not null, created_at timestamptz not null default now(),
 primary key(organization_id,contact_id,label_id),
 foreign key(organization_id,label_id) references crm_label on delete cascade
);
create index crm_label_index on crm_contact_label(organization_id,label_id,contact_id);
create table crm_label_history (
 organization_id text not null,contact_id text not null references contact(id) on delete cascade,
 label_id uuid not null, added boolean not null, actor text not null,created_at timestamptz not null default now(),
 foreign key(organization_id,label_id) references crm_label on delete cascade
);
create index crm_label_timeline on crm_label_history(organization_id,contact_id,created_at desc);
create table crm_label_rule (
 organization_id text not null, id uuid default gen_random_uuid(),label_id uuid not null,
 event text not null, terms text[] not null, remove boolean not null, hours int not null, owner_id text not null,
 primary key(organization_id,id),foreign key(organization_id,label_id) references crm_label on delete cascade
);
create index crm_label_by_event on crm_label_rule(organization_id,event);
create table crm_label_view (
 organization_id text not null references organization(id) on delete cascade,user_id text not null references "user"(id) on delete cascade,name text not null,labels uuid[] not null,primary key(organization_id,user_id,name)
);
create function crm_apply_label(org text,ct text,lab uuid,adding boolean,actor_name text) returns boolean language plpgsql as $$
begin
 if not exists(select 1 from contact where organization_id=org and id=ct) then return false; end if;
 if adding then
  insert into crm_contact_label(organization_id,contact_id,label_id) select org,ct,lab from crm_label where organization_id=org and id=lab and not archived on conflict do nothing;
 else
  delete from crm_contact_label where organization_id=org and contact_id=ct and label_id=lab;
 end if;
 if not found then return false; end if;
 insert into crm_label_history(organization_id,contact_id,label_id,added,actor) values(org,ct,lab,adding,actor_name);
 return true;
end $$;
create function crm_event_label() returns trigger language plpgsql as $$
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
  select contact_id into ct from conversation where organization_id=org and id=new.conversation_id and not is_test;
  body:=new.text;
 when 'won' then
  if not exists(select 1 from pipeline_stage where organization_id=org and id=new.stage_id and kind='won') or (tg_op='UPDATE' and old.stage_id=new.stage_id) then return new;end if;
  ct:=new.contact_id;
 when 'prospect' then
  if new.contact_id is null or (tg_op='UPDATE' and old.contact_id is not distinct from new.contact_id) then return new;end if;
  ct:=new.contact_id;
 when 'paid' then
  if new.payment_confirmed_at is null or (tg_op='UPDATE' and old.payment_confirmed_at is not null) then return new;end if;
  select contact_id into ct from conversation where organization_id=org and id=new.conversation_id and not is_test;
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
create trigger crm_label_instagram after insert or update of lead_id on instagram_automation_event for each row execute function crm_event_label('instagram');
create trigger crm_label_msg after insert on message for each row execute function crm_event_label('message');
create trigger crm_label_won after insert or update of stage_id on lead for each row execute function crm_event_label('won');
create trigger crm_label_prospect after insert or update of contact_id on prospect_company for each row execute function crm_event_label('prospect');
create trigger crm_label_paid after insert or update of payment_confirmed_at on asaas_charge for each row execute function crm_event_label('paid');
create trigger crm_label_course after insert on academy_grant for each row execute function crm_event_label('course');
alter table followup_rule add column label_id uuid, add foreign key (organization_id,label_id) references crm_label(organization_id,id);

alter table ai_voice_settings alter column api_key drop not null;
