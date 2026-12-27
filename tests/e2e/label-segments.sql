-- Execute exclusivamente em banco vazio de teste com psql -v ON_ERROR_STOP=1.
begin;
create schema qa_segments;
set local search_path to qa_segments;
create table organization(id text primary key);
create table prospect_company(organization_id text,contact_id text);
create function crm_cadence_stop(c prospect_company) returns text language sql stable as $$ select null::text $$;
create table followup_rule(organization_id text);
create table contact(organization_id text,id text,archived_at timestamptz,wa_identity text, created_at timestamptz);
create table conversation(organization_id text, contact_id text, is_test boolean, last_message_at timestamptz,last_inbound_at timestamptz);
create table crm_label(organization_id text,id uuid, archived boolean default false);
create table crm_contact_label(organization_id text,contact_id text,label_id uuid);
\ir ../../drizzle/0225_label_segments.sql
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); sid uuid:=gen_random_uuid();
begin
 insert into organization values('org'),('another');
 insert into contact values('org','a',null,null,now()-interval '20 days'),('another','b',null,null,now());
 insert into crm_label(organization_id,id) values('org',a),('org',b);
 insert into crm_contact_label values('org','a',a);
 insert into crm_label_segment values('org',sid,'Público','all',array[a,b],'{}',7);
 assert not crm_in_label_segment('org','a',sid);
 update crm_label_segment set mode='any';
 assert crm_in_label_segment('org','a',sid);
 assert not crm_in_label_segment('another','a',sid);
 assert not crm_in_label_segment('org','b',sid);
 update crm_label_segment set included=array[a],excluded=array[b];
 assert crm_in_label_segment('org','a',sid);
 insert into crm_contact_label values('org','a',b);
 assert not crm_in_label_segment('org','a',sid);
 delete from crm_contact_label where label_id=b;
 update crm_label set archived=true where id=b;
 assert not crm_in_label_segment('org','a',sid);
 update crm_label set archived=false;
 insert into conversation values('org','a',false,now()-interval '20 days',now());
 assert not crm_in_label_segment('org','a',sid);
 update crm_label_segment set days=0;
 assert crm_label_audience('org','a',a,sid);
 update crm_label set block_campaigns=true where id=a;
 assert not crm_label_audience('org','a',null,null);
 assert crm_cadence_stop(row('org','a')::prospect_company)='Contato bloqueado por etiqueta';
 assert crm_cadence_stop(row('org',null)::prospect_company) is null;
 update crm_label set block_campaigns=false;
 update crm_label_segment set archived=true;
 assert not crm_label_audience('org','a',a,sid);
 assert crm_label_audience('org','a',null,null);
end $$;
rollback;
