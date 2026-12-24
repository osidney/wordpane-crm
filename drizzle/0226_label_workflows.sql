create table crm_label_workflow (
 organization_id text not null references organization(id) on delete cascade,
 id uuid not null default gen_random_uuid(),
 owner_id text not null, name text not null, event text not null, config jsonb not null,
 active boolean not null default true, version integer not null default 1,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 primary key(organization_id,id)
);
create index crm_workflow_events on crm_label_workflow(organization_id,event) where active;
create table crm_label_run (
 organization_id text not null references organization(id) on delete cascade,
 id uuid not null default gen_random_uuid(), workflow_id uuid not null,
 version integer not null, name text not null, event text not null,
 source_id text not null, contact_id text not null, conversation_id text, lead_id text, stage_id text,
 state text not null default 'pending' check (state in ('pending','done','skipped','error')),
 summary text not null default '', created_at timestamptz not null default now(), finished_at timestamptz,
 primary key(organization_id,id)
);
create index crm_label_pending on crm_label_run(created_at) where state='pending';
create index crm_label_recent on crm_label_run(organization_id,created_at desc);
--> statement-breakpoint
create function crm_workflow_matches(cfg jsonb, body text, labels text[], stage text, source_label text)
returns boolean language sql immutable as $$
 select coalesce(
 (not cfg?'require' or cfg->>'require'=any(labels)) and
 (not cfg?'exclude' or not (cfg->>'exclude'=any(labels))) and
 (not cfg?'sourceStage' or cfg->>'sourceStage'=stage) and
 (not cfg?'sourceLabel' or cfg->>'sourceLabel'=source_label) and
 (jsonb_array_length(cfg->'terms')=0 or exists(
   select 1 from jsonb_array_elements_text(cfg->'terms') term where strpos(lower(body),lower(term))>0
 )),false)
$$;
--> statement-breakpoint
create function crm_workflow_capture() returns trigger language plpgsql as $$
declare
 org text:=new.organization_id; ev text:=tg_argv[0]; ct text; cv text; ld text;
 stage text; lab text; body text:=''; src text; labels text[];
begin
 if current_setting('crm.label_workflow',true)='on' then return new;end if;
 if ev='label' then
  -- Não entre em cadeias causadas por expiração, exclusividade, fusão ou regras antigas.
  if new.actor like any(array['merge:%','workflow:%','expiry:%','exclusive:%','rule:%']) then return new;end if;
  if new.actor not like 'ai:%' and new.actor not like 'dynamic:%' and not exists(
   select 1 from member m where m.organization_id=org and m.user_id=new.actor and not m.team_invitation_pending
   and (m.role='owner' or m.crm_policy is null or m.crm_policy#>>'{modules,contacts}'='operate')
  ) then return new;end if;
  ev:=case when new.added then 'added' else 'removed' end;
 end if;
 if not exists(select 1 from crm_label_workflow where organization_id=org and active and event=ev) then return new;end if;
 case ev
 when 'message' then
  if new.direction<>'in' or new.type<>'text' then return new;end if;
  cv:=new.conversation_id;body:=new.text;
 when 'stage' then
  if new.removed_from_funnel_at is not null or (tg_op='UPDATE' and new.stage_id is not distinct from old.stage_id) then return new;end if;
  ld:=new.id;
 when 'form','instagram' then
  if new.lead_id is null or (tg_op='UPDATE' and old.lead_id is not distinct from new.lead_id) then return new;end if;
  ld:=new.lead_id;
  if ev='instagram' then
   if new.kind<>'comment' then return new;end if;
   body:=new.text;
  else
   select string_agg(v#>>'{}', E'\n') into body from jsonb_path_query(new.content::jsonb,'strict $.** ? (@.type() == "string")') v;
  end if;
 when 'proposal','accepted' then
  if new.status<>(case when ev='proposal' then 'published' else 'accepted' end) or (tg_op='UPDATE' and old.status=new.status) then return new;end if;
  ct:=new.contact_id;body:=new.title;
 when 'contract','cancel' then
  if new.state<>(case when ev='contract' then 'accepted' else 'cancelled' end) or (tg_op='UPDATE' and old.state=new.state) then return new;end if;
  ct:=new.contact_id;
 when 'overdue','paid' then
  if ev='paid' then
   if new.payment_confirmed_at is null or (tg_op='UPDATE' and old.payment_confirmed_at is not null) then return new;end if;
  elsif new.payment_status is distinct from 'OVERDUE' or (tg_op='UPDATE' and old.payment_status='OVERDUE') then return new;
  end if;
  ld:=new.lead_id;cv:=new.conversation_id;body:=new.description;
 when 'course','certificate' then
  select contact_id into ct from customer_portal_member where organization_id=org and id=new.member_id and active;
  if ev='certificate' then body:=new.title;end if;
 when 'conversion' then
  if new.state<>'accepted' or (tg_op='UPDATE' and old.state=new.state) then return new;end if;
  ld:=new.lead_id;body:=new.event_name;src:=new.event_id;
 when 'prospect' then
  if tg_op='UPDATE' and old.contact_id is not distinct from new.contact_id then return new;end if;
  ct:=new.contact_id;
 when 'added','removed' then
  ct:=new.contact_id;lab:=new.label_id;src:=lab;
 end case;
 if src is null then src:=new.id;end if;
 if cv is not null then
  select contact_id into ct from conversation where organization_id=org and id=cv and not archived and not is_test and not crm_confidential;
  if ct is null then return new;end if;
 end if;
 if ld is not null then
  select contact_id,stage_id into ct,stage from lead where organization_id=org and id=ld and removed_from_funnel_at is null and (ct is null or contact_id=ct);
 end if;
 if not exists(select 1 from contact where organization_id=org and id=ct and archived_at is null and coalesce(wa_identity,'') not like '%@g.us') then return new;end if;
 if exists(select 1 from conversation where organization_id=org and contact_id=ct and crm_confidential)
 or (exists(select 1 from conversation where organization_id=org and contact_id=ct and is_test)
     and not exists(select 1 from conversation where organization_id=org and contact_id=ct and not is_test)) then return new;end if;
 labels:=array(select label_id::text from crm_contact_label where organization_id=org and contact_id=ct);
 insert into crm_label_run(organization_id,workflow_id,version,name,event,source_id,contact_id,conversation_id,lead_id,stage_id)
 select org,id,version,name,ev,src,ct,cv,ld,stage from crm_label_workflow
 where organization_id=org and active and event=ev and crm_workflow_matches(config,body,labels,stage,lab);
 return new;
exception when others then
 raise warning 'Falha ao registrar fluxo de etiquetas (%) %',ev,sqlstate;
 return new;
end $$;
--> statement-breakpoint
create trigger crm_flow_message after insert on message for each row execute function crm_workflow_capture('message');
create trigger crm_flow_stage after insert or update of stage_id on lead for each row execute function crm_workflow_capture('stage');
create trigger crm_flow_instagram after insert or update of lead_id on instagram_automation_event for each row execute function crm_workflow_capture('instagram');
create trigger crm_flow_form after insert or update of lead_id on form_answer for each row execute function crm_workflow_capture('form');
create trigger crm_flow_proposal after insert or update of status on crm_proposal for each row execute function crm_workflow_capture('proposal');
create trigger crm_flow_accepted after insert or update of status on crm_proposal for each row execute function crm_workflow_capture('accepted');
create trigger crm_flow_contract after insert or update of state on commerce_contract for each row execute function crm_workflow_capture('contract');
create trigger crm_flow_cancel after insert or update of state on commerce_contract for each row execute function crm_workflow_capture('cancel');
create trigger crm_flow_paid after insert or update of payment_confirmed_at on asaas_charge for each row execute function crm_workflow_capture('paid');
create trigger crm_flow_overdue after insert or update of payment_status on asaas_charge for each row execute function crm_workflow_capture('overdue');
create trigger crm_flow_course after insert on academy_grant for each row execute function crm_workflow_capture('course');
create trigger crm_flow_certificate after insert on academy_certificate for each row execute function crm_workflow_capture('certificate');
create trigger crm_flow_prospect after insert or update of contact_id on prospect_company for each row execute function crm_workflow_capture('prospect');
create trigger crm_flow_conversion after insert or update of state on marketing_conversion_receipt for each row execute function crm_workflow_capture('conversion');
create trigger crm_flow_label after insert on crm_label_history for each row execute function crm_workflow_capture('label');
--> statement-breakpoint
-- Políticas adicionais da 0227. Não permita substituir uma etiqueta dinâmica por exclusividade.
create function crm_workflow_writable(l crm_label) returns boolean language sql stable as $$
 select not l.archived and to_jsonb(l)->>'apply_team' is null
 and coalesce(to_jsonb(l)->>'dynamic_kind','')=''
 and coalesce(to_jsonb(l)->>'human_only','false')='false'
 and coalesce(to_jsonb(l)->>'block_campaigns','false')='false'
 and not exists(select 1 from crm_label sibling where sibling.organization_id=l.organization_id
   and sibling.category=l.category and not sibling.archived
   having bool_or(to_jsonb(sibling)->>'exclusive_group'='true') and bool_or(to_jsonb(sibling)->>'dynamic_kind'<>''))
$$;
--> statement-breakpoint
-- Avaliada ao salvar e novamente na execução para respeitar revogações.
create function crm_workflow_allowed(org text,owner_key text,cfg jsonb) returns boolean language sql stable as $$
 select exists(select 1 from member m where m.organization_id=org and m.id=owner_key and not m.team_invitation_pending
  and (m.role='owner' or (m.role='admin' and m.crm_policy is null and cfg->>'event'<>'conversion'
   and not exists(select 1 from conversation where organization_id=org and crm_confidential)
   and not exists(select 1 from crm_connection_access where organization_id=org and not crm_can_use_connection(org,connection_key,m.id)))))
 and not exists(select 1 from unnest(array[cfg->>'add',cfg->>'remove',cfg->>'require',cfg->>'exclude',cfg->>'sourceLabel']) x
  where x is not null and not exists(select 1 from crm_label where organization_id=org and id=x::uuid and not archived))
 and not exists(select 1 from crm_label l where l.organization_id=org and l.id in ((cfg->>'add')::uuid,(cfg->>'remove')::uuid)
  and not crm_workflow_writable(l))
 and (not cfg?'task' or (
  exists(select 1 from settings_module where organization_id=org and module='tasks')
  and exists(select 1 from member where organization_id=org and id=cfg#>>'{task,member}' and not team_invitation_pending
   and (role='owner' or crm_policy is null or crm_policy#>>'{modules,tasks}'='operate'))))
 and (not cfg?'assign' or exists(select 1 from member where organization_id=org and id=cfg->>'assign' and not team_invitation_pending
   and (role='owner' or crm_policy is null or crm_policy#>>'{modules,inbox}'='operate')))
 and (not cfg?'sourceStage' or exists(select 1 from pipeline_stage where organization_id=org and id=cfg->>'sourceStage'))
 and (not cfg?'move' or exists(select 1 from pipeline_stage dest where dest.organization_id=org and dest.id=cfg->>'move' and dest.kind='open'
  and (not cfg?'sourceStage' or exists(select 1 from pipeline_stage st where st.organization_id=org and st.id=cfg->>'sourceStage'
    and st.kind='open' and st.funnel_id is not distinct from dest.funnel_id and st.id<>dest.id))))
$$;
--> statement-breakpoint
create function crm_workflow_execute(org text, run_key uuid, move_to text default null) returns boolean language plpgsql as $$
declare
 j crm_label_run%rowtype; r crm_label_workflow%rowtype; cfg jsonb; ct text; task jsonb;
 reason text; summary_parts text[]:='{}'; prior text:=current_setting('crm.label_workflow',true);
begin
 select * into j from crm_label_run where organization_id=org and id=run_key and state='pending' for update;
 if not found then return false; end if;
 select * into r from crm_label_workflow where organization_id=org and id=j.workflow_id for share;
 cfg:=r.config;ct:=j.contact_id;task:=cfg->'task';
 if r.id is null or not r.active or r.version<>j.version or cfg->>'move' is distinct from move_to then reason:='Regra alterada ou pausada';
 elsif not crm_workflow_allowed(org,r.owner_id,cfg) then reason:='Permissão ou configuração indisponível';
 elsif not exists(select 1 from contact where organization_id=org and id=ct and archived_at is null and coalesce(wa_identity,'') not like '%@g.us' for update) then reason:='Contato indisponível';
 elsif exists(select 1 from conversation where organization_id=org and contact_id=ct and crm_confidential) then reason:='Contato com conversa restrita';
 elsif j.conversation_id is not null and not exists(select 1 from conversation where organization_id=org and contact_id=ct and id=j.conversation_id and not is_test and not archived and not crm_confidential for update) then reason:='Conversa indisponível';
 elsif j.lead_id is not null and not exists(select 1 from lead where organization_id=org and id=j.lead_id and contact_id=ct and removed_from_funnel_at is null and stage_id=j.stage_id) then reason:='Negociação alterada';
 elsif move_to is not null and not exists(select 1 from pipeline_stage st join pipeline_stage dest on dest.organization_id=st.organization_id and dest.funnel_id is not distinct from st.funnel_id
  where st.organization_id=org and st.id=j.stage_id and st.kind='open' and dest.kind='open' and dest.id=move_to and st.id<>dest.id for share) then reason:='Etapa incompatível';
 elsif task is not null and not exists(select 1 from member m where organization_id=org and id=task->>'member'
  and (m.role='owner' or m.crm_policy is null or m.crm_policy#>>'{modules,contacts}' in ('operate','read')) and (m.role='owner' or crm_can_read_contact(org,ct,m.id,coalesce(m.crm_policy->>'scope','all'),coalesce((m.crm_policy->>'triage')::boolean,true)))) then reason:='Responsável sem acesso ao contato';
 elsif cfg?'assign' and not exists(select 1 from conversation c join contact p on p.organization_id=c.organization_id and p.id=c.contact_id
  where c.organization_id=org and c.id=j.conversation_id and crm_can_use_connection(org,crm_contact_connection(c.channel,p.wa_identity),cfg->>'assign')) then reason:='Responsável sem acesso à conexão';
 end if;
 if reason is not null then
  update crm_label_run set state='skipped',finished_at=now(),summary=reason where organization_id=org and id=run_key;
  return false;
 end if;
 perform set_config('crm.label_workflow','on',true);
 if cfg?'remove' then
  if crm_apply_label(org,ct,(cfg->>'remove')::uuid,false,'workflow:'||r.id) then summary_parts:=array_append(summary_parts,'Etiqueta removida');end if;
 end if;
 if cfg?'add' then
  if crm_apply_label(org,ct,(cfg->>'add')::uuid,true,'workflow:'||r.id) then summary_parts:=array_append(summary_parts,'Etiqueta aplicada');end if;
 end if;
 if cfg?'assign' then
  update conversation set assignee_id=cfg->>'assign',updated_at=now() where organization_id=org and id=j.conversation_id and assignee_id is null;
  if found then summary_parts:=array_append(summary_parts,'Conversa atribuída');end if;
 end if;
 if task is not null then
  insert into crm_task(organization_id,creator_id,assignee_id,participant_ids,title,due_at,links,request_id,request_hash,priority)
  values(org,r.owner_id,task->>'member',array[]::text[],task->>'title',now()+make_interval(hours=>(task->>'hours')::int),
   jsonb_build_array(jsonb_build_object('kind','contact','id',ct)),run_key,repeat('0',64),(task->>'priority')::int);
  summary_parts:=array_append(summary_parts,'Tarefa criada');
 end if;
 -- Mantém a proteção ligada no restante da transação de moveLeadToStage.
 if move_to is not null then summary_parts:=array_append(summary_parts,'Etapa alterada');
 else perform set_config('crm.label_workflow',coalesce(prior,''),true);end if;
 update crm_label_run set state=case when cardinality(summary_parts)>0 then 'done' else 'skipped' end,
  finished_at=now(),summary=case when cardinality(summary_parts)>0 then array_to_string(summary_parts,' · ') else 'Nenhuma mudança necessária' end
 where organization_id=org and id=run_key;
 return true;
end $$;
