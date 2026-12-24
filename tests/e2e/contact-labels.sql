-- Execute somente na demonstração local, com um único proprietário.
do $$
declare org text; own text; lab uuid; cv text; ct text; n int;
begin
 if (select count(*) from member)<>1 then raise exception 'Exige uma instalação de teste';end if;
 select organization_id,id into strict org,own from member where role='owner';
 select c.id,c.contact_id into strict cv,ct from conversation c join contact p on p.organization_id=c.organization_id and p.id=c.contact_id where c.organization_id=org and not c.is_test and p.archived_at is null and coalesce(p.wa_identity,'') not like '%@g.us' limit 1;
 insert into crm_label(organization_id,name,category,color) values(org,'Teste de regressão 318','Testes',1) returning id into lab;
 insert into crm_label_rule(organization_id,label_id,event,terms,remove,hours,owner_id) values(org,lab,'message',array['quero','curso'],false,4,own);
 create temporary table label_mock(organization_id text,conversation_id text,direction text,type text,text text);
 create trigger mock_event after insert on label_mock for each row execute function crm_event_label('message');
 insert into label_mock values(org,cv,'out','text','quero'),(org,cv,'in','text','outro');
 if exists(select 1 from crm_contact_label where label_id=lab) then raise exception 'falso positivo';end if;
 insert into label_mock values(org,cv,'in','text','CURSO'),(org,cv,'in','text','quero');
 select count(*) into n from crm_label_history where label_id=lab and contact_id=ct;
 if n<>1 or (select count(*) from crm_task where organization_id=org and title='Acompanhar · Teste de regressão 318')<>1 then raise exception 'Falha de idempotência %',n;end if;
 if crm_apply_label('other',ct,lab,true,'test') then raise exception 'escopo';end if;
 if not crm_apply_label(org,ct,lab,false,'test') then raise exception 'remoção';end if;
end $$;
do $$
declare org text; own text; lab uuid; ct text; ev text; n int;
begin
 if (select count(*) from member)<>1 then raise exception 'Exige uma instalação de teste';end if;
 select organization_id,id into strict org,own from member where role='owner';
 create temporary table mock_source as select p.organization_id,p.id as contact_id,c.id as conversation_id,l.id as lead_id,
 st.id as stage_id,'comment' as kind,'curso' as text,now() as payment_confirmed_at,null::uuid as member_id from contact p
 join conversation c on c.contact_id=p.id and not c.is_test join lead l on l.contact_id=p.id
 join pipeline_stage st on st.organization_id=p.organization_id and st.kind='won'
 where p.organization_id=org and p.archived_at is null and coalesce(p.wa_identity,'') not like '%@g.us' limit 1;
 select contact_id into strict ct from mock_source;
 create temporary table mock_events as select * from mock_source where false;
 foreach ev in array array['instagram','paid','prospect','won','course'] loop
  if ev='course' then
   update mock_source set (member_id,contact_id)=(select m.id,m.contact_id from customer_portal_member m join contact p on p.id=m.contact_id where m.organization_id=org and m.active and p.archived_at is null limit 1);
   select contact_id into strict ct from mock_source;
  end if;
  insert into crm_label(organization_id,name,category,color) values(org,'Teste '||ev,'Testes',1) returning id into lab;
  insert into crm_label_rule(organization_id,label_id,event,terms,remove,hours,owner_id) values(org,lab,ev,array[]::text[],false,0,own);
  execute format('create trigger mock_event after insert on mock_events for each row execute function crm_event_label(%L)',ev);
  insert into mock_events select * from mock_source;
  drop trigger mock_event on mock_events;
  select count(*) into n from crm_contact_label where label_id=lab and contact_id=ct;
  if n<>1 then raise exception 'Falha de evento %',ev;end if;
 end loop;
end $$;
