-- Somente em uma transação de teste com rollback.
do $$
declare org text:='qa325'; ct text:='qa325c'; cv text:='qa325v'; a uuid;b uuid; kind text; plan text; student_id uuid; course uuid;
begin
 insert into organization(id,name) values(org,'Demonstração');
 insert into contact(id,organization_id,name,wa_identity) values(ct,org,'Teste','51988888888');
 insert into conversation(id,organization_id,contact_id,last_message_at) values(cv,org,ct,now()-interval '35 days');
 insert into crm_label(organization_id,name,category,color,dynamic_kind,threshold) values(org,'Inatividade','Testes',3,'inactive',30) returning id into a;
 foreach kind in array array['risk','hot','vip','active','proposal','expired','student','graduate','renewal','overdue'] loop
  if exists(select 1 from crm_label_candidates(org,kind,7)) then raise exception 'falso positivo %',kind;end if;
 end loop;
 insert into crm_proposal(organization_id,contact_id,title,total_cents,billing_type,valid_until,due_date,content,payer_snapshot,status,created_at)
 values(org,ct,'Proposta',100,'PIX',current_date+2,current_date+3,'{}','{}','published',now()-interval '9 days');
 if not exists(select 1 from crm_label_candidates(org,'proposal',7)) then raise exception 'proposta';end if;
 update crm_proposal set valid_until=current_date-1 where organization_id=org;
 if not exists(select 1 from crm_label_candidates(org,'expired',0)) or exists(select 1 from crm_label_candidates(org,'proposal',7)) then raise exception 'proposta vencida';end if;
 insert into customer_portal_member(organization_id,contact_id,email,role,active) values(org,ct,'qa325@example.test','manager',true) returning id into student_id;
 insert into academy_course(organization_id,data) values(org,'{}') returning id into course;
 insert into academy_progress(organization_id,member_id,course_id,lesson_id,done,updated_at) values(org,student_id,course,gen_random_uuid(),false,now()-interval '20 days');
 if not exists(select 1 from crm_label_candidates(org,'student',14)) then raise exception 'aluno parado';end if;
 insert into academy_certificate(organization_id,member_id,course_id,title,student,instructor,minutes) values(org,student_id,course,'Aula','QA','QA',30);
 if exists(select 1 from crm_label_candidates(org,'student',14)) or not exists(select 1 from crm_label_candidates(org,'graduate',0)) then raise exception 'certificado';end if;
 insert into commerce_plan(organization_id,data) values(org,'{}') returning id into plan;
 insert into commerce_contract(organization_id,contact_id,plan_id,state,starts_on,ends_on,minimum_until,body,body_hash,snapshot,evidence,accepted_at)
 values(org,ct,plan,'active',current_date-10,current_date+2,current_date-1,'Contrato','qa','{}','{}',now());
 insert into asaas_charge(id,organization_id,lead_id,conversation_id,billing_type,environment,fingerprint,payer_key,amount_cents,description,due_date,create_state,payment_status)
 values('qa325',org,'qa325',cv,'PIX','sandbox','qa325','qa325',100,'Teste',(current_date-1)::text,'ready','PENDING');
 insert into pipeline_stage(id,organization_id,name,position,kind) values('qa325open',org,'Aberta',1,'open'),('qa325won',org,'Ganha',2,'won');
 insert into lead(id,organization_id,contact_id,stage_id,priority,last_activity_at) values('qa325',org,ct,'qa325open','alta',now());
 foreach kind in array array['active','renewal','overdue','hot'] loop
   if not exists(select 1 from crm_label_candidates(org,kind,7) where crm_label_candidates.ct='qa325c') then raise exception 'faltou %',kind; end if;
 end loop;
 update lead set last_activity_at=now()-interval '8 days' where organization_id=org;
 if not exists(select 1 from crm_label_candidates(org,'risk',7)) then raise exception 'risco';end if;
 update lead set stage_id='qa325won',currency='BRL',amount_cents=50000 where organization_id=org;
 if not exists(select 1 from crm_label_candidates(org,'vip',500)) or exists(select 1 from crm_label_candidates(org,'vip',501)) then raise exception 'valor VIP';end if;
 update asaas_charge set payment_confirmed_at=now() where organization_id=org;
 update commerce_contract set state='cancelled' where organization_id=org;
 if exists(select 1 from crm_label_candidates(org,'active',7)) or exists(select 1 from crm_label_candidates(org,'overdue',7)) then raise exception 'pagamento ou cancelamento';end if;
 if crm_refresh_labels(org,a)<>1 then raise exception 'classificação';end if;
 if crm_refresh_labels(org,a)<>0 then raise exception 'duplicata';end if;
 update conversation set last_message_at=now() where organization_id=org and id=cv;
 if crm_refresh_labels(org,a)<>1 then raise exception 'remoção dinâmica';end if;
 perform crm_apply_label(org,ct,a,true,'manual');
 if crm_refresh_labels(org,a)<>0 then raise exception 'atribuição manual';end if;
 update crm_label set dynamic_kind='',exclusive_group=true where organization_id=org and id=a;
 insert into crm_label(organization_id,name,category,color,ttl_days) values(org,'Retorno','Testes',3,2) returning id into b;
 perform crm_apply_label(org,ct,b,true,'manual');
 if exists(select 1 from crm_contact_label where organization_id=org and label_id=a) then raise exception 'exclusividade';end if;
 update crm_contact_label set expires_at=now()-interval '1 minute' where organization_id=org and expires_at>now();
 if crm_refresh_labels(org)<>1 then raise exception 'validade';end if;
 update crm_label set ttl_days=0,exclusive_group=false where organization_id=org;
 update crm_label set block_campaigns=true,human_only=true where organization_id=org and id=b;
 perform crm_apply_label(org,ct,b,true,'manual');
 if not crm_labels_human(org,cv) or crm_label_audience(org,ct,null,null) or crm_apply_label(org,ct,b,false,'rule:won') then raise exception 'proteção';end if;
 if crm_merge_labels(org,b,a,'qa') then raise exception 'mesclar protegido';end if;
 update crm_label set block_campaigns=false,human_only=false where organization_id=org;
 insert into crm_record_label(organization_id,record_kind,record_id,label_id) values(org,'conversation',cv,b);
 if not crm_merge_labels(org,b,a,'qa') then raise exception 'mesclar';end if;
 if not exists(select 1 from crm_contact_label where organization_id=org and label_id=a) or not exists(select 1 from crm_record_label where organization_id=org and label_id=a) then raise exception 'perda de vínculos';end if;
 update crm_label set ai_mode='assisted' where organization_id=org and id=a;
 insert into message(id,organization_id,conversation_id,direction,type,text) values('qa325m',org,cv,'in','text','teste');
 if not exists(select 1 from crm_label_inference where organization_id=org and contact_id=ct) then raise exception 'classificador';end if;
end $$;
