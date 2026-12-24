-- Executar somente em banco temporário sem dados.
begin;
do $$
declare
 org text:='qa-flows'; own text:='mflow'; lab uuid; lab2 uuid; cfg jsonb; run_id uuid; ev text; portal_id uuid;
begin
 if exists(select 1 from organization) then raise exception 'Exige banco isolado vazio';end if;
 insert into organization(id,name) values(org,'Teste');
 insert into "user"(id,name,email) values('uflow','Teste','flow@example.test');
 insert into member(id,user_id,organization_id,role) values(own,'uflow',org,'owner');
 insert into settings_module(organization_id,module) values(org,'tasks');
 insert into contact(organization_id,id,name,wa_identity) values(org,'ct','Contato','12345678901');
 insert into conversation(organization_id,id,contact_id) values(org,'cv','ct');
 insert into crm_label(organization_id,name,category,color) values(org,'Comercial','Testes',1) returning id into lab;
 insert into crm_label(organization_id,name,category,color) values(org,'Relacionamento','Testes',2) returning id into lab2;
 cfg:=jsonb_build_object('event','message','name','Interesse','terms',array['quero','curso'],'add',lab,'assign',own,'task',jsonb_build_object('member',own,'title','Ligar','hours',4,'priority',2));
 if not crm_workflow_allowed(org,own,cfg) or crm_workflow_allowed('outra',own,cfg) then raise exception 'escopo';end if;
 insert into crm_label_workflow(organization_id,name,event,config,owner_id)
 values(org,'Interesse','message',cfg,own),(org,'Auto','added',jsonb_build_object('event','added','terms','[]'::jsonb,'sourceLabel',lab,'add',lab2),own);
 insert into message(id,organization_id,conversation_id,direction,type,text) values('m1',org,'cv','out','text','quero'),('m2',org,'cv','in','text','outra');
 if exists(select 1 from crm_label_run) then raise exception 'Falso positivo';end if;
 insert into message(id,organization_id,conversation_id,direction,type,text) values('m3',org,'cv','in','text','CURSO');
 select id into strict run_id from crm_label_run;
 if crm_workflow_execute('outra',run_id) or not crm_workflow_execute(org,run_id) then raise exception 'efeito';end if;
 if crm_workflow_execute(org,run_id) or (select count(*) from crm_label_run)<>1 or (select count(*) from crm_task)<>1 or
 (select assignee_id from conversation) is distinct from own or (select label_id from crm_contact_label) is distinct from lab then raise exception 'Efeitos inválidos ou recursão';end if;
 perform crm_apply_label(org,'ct',lab,false,'uflow');
 perform crm_apply_label(org,'ct',lab,true,'uflow');
 select id into strict run_id from crm_label_run where state='pending';
 update crm_label_workflow set active=false where event='added';
 perform crm_workflow_execute(org,run_id); if not exists(select 1 from crm_label_run where id=run_id and state='skipped') then raise exception 'pausa';end if;
 if crm_workflow_allowed(org,own,jsonb_set(cfg,'{task,member}','"missing"')) then raise exception 'membro inválido';end if;
 update crm_label set human_only=true where organization_id=org and id=lab;
 if crm_workflow_allowed(org,own,cfg) then raise exception 'etiqueta protegida';end if;
 update crm_label set human_only=false where organization_id=org and id=lab;
 update crm_label_workflow set active=true where event='added';
 insert into crm_label_workflow(organization_id,name,event,config,owner_id)
 values(org,'Remover','removed',jsonb_build_object('event','removed','terms','[]'::jsonb,'sourceLabel',lab,'add',lab2),own);
 perform crm_apply_label(org,'ct',lab,false,'uflow');
 select id into strict run_id from crm_label_run where state='pending' and event='removed';
 perform crm_workflow_execute(org,run_id);
 if not exists(select 1 from crm_contact_label where organization_id=org and label_id=lab2) then raise exception 'evento de remoção';end if;
 perform crm_apply_label(org,'ct',lab,true,'exclusive:test');
 if exists(select 1 from crm_label_run where state='pending') then raise exception 'ator técnico';end if;
 if not crm_workflow_matches(jsonb_build_object('terms',array['quero'],'require',lab,'exclude',lab2),'QUERO',array[lab::text],null,null) or
 crm_workflow_matches(jsonb_build_object('terms','[]'::jsonb,'exclude',lab2),'',array[lab2::text],null,null) then raise exception 'simulação';end if;
 insert into pipeline_stage(organization_id,id,name,position) values(org,'s1','Etapa inicial',1),(org,'s2','Contato',2);
 insert into lead(organization_id,id,contact_id,stage_id) values(org,'lead1','ct','s1');
 insert into customer_portal_member(organization_id,contact_id,role,email) values(org,'ct','manager','a@example.test') returning id into portal_id;
 create temp table event_mock(organization_id text,id text,contact_id text,conversation_id text,lead_id text,
 member_id uuid,state text,status text,stage_id text,kind text,text text,content jsonb,title text,
 removed_from_funnel_at timestamp,payment_confirmed_at timestamp,payment_status text,description text,event_name text,event_id text);
 foreach ev in array array['stage','prospect','form','instagram','course','certificate','proposal','accepted','contract','cancel','overdue','paid','conversion'] loop
  insert into crm_label_workflow(organization_id,name,event,config,owner_id)
   values(org,ev,ev,jsonb_build_object('event',ev,'name',ev,'terms','[]'::jsonb,'add',lab2),own);
  execute format('create trigger capture_event after insert on event_mock for each row execute function crm_workflow_capture(%L)',ev);
  insert into event_mock values(org,'lead1','ct','cv','lead1',portal_id,case when ev='cancel' then 'cancelled' else 'accepted' end,
   case when ev='proposal' then 'published' else 'accepted' end,'s1','comment','quero','{"nome":"Teste"}','Título',null,now(),'OVERDUE','Exemplo','Compra','evt1');
  drop trigger capture_event on event_mock;
  if (select count(*) from crm_label_run j where j.event=ev and state='pending')<>1 then raise exception 'evento %',ev;end if;
 end loop;
 select id into strict run_id from crm_label_run where event='stage';
 update crm_label_workflow set config=config||'{"move":"s2"}'::jsonb where event='stage';
 if not crm_workflow_execute(org,run_id,'s2') then raise exception 'validação de etapa';end if;
 if current_setting('crm.label_workflow',true) is distinct from 'on' then raise exception 'guarda de recursão';end if;
end $$;
rollback;
