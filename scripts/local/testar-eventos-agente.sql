-- Executar com psql no banco local antes ou depois da migração. Tudo fica no esquema de teste.
\set ON_ERROR_STOP 1
BEGIN;
CREATE SCHEMA qa_agent_hooks;
SET LOCAL search_path = qa_agent_hooks;
CREATE TABLE crm_integration_hook (id int, organization_id text, enabled boolean, events text[]);
CREATE TABLE crm_integration_delivery(hook_id int, event text, record_id text,data jsonb);
CREATE TABLE contact(id text,organization_id text,archived_at timestamptz);
CREATE TABLE conversation(id text,organization_id text,is_test boolean);
CREATE TABLE agent_turn(id text,organization_id text,agent text,conversation_id text,state text,sent_at timestamptz,mode text);
CREATE TABLE lead_stage_event(id text,organization_id text,lead_id text,contact_id text,agent_snapshot jsonb,approximate boolean,from_stage_id text,to_stage_id text,occurred_at timestamptz);
\ir ../../drizzle/0167_agent_hooks.sql
INSERT INTO crm_integration_hook SELECT id, org, enabled, ARRAY['agent.replied','agent.stage_changed'] FROM (VALUES(1,'a',true),(2,'b',true),(3,'a',false)) v(id,org,enabled);
INSERT INTO crm_integration_hook VALUES (4,'a',true,ARRAY['lead.stage_changed']);
INSERT INTO contact VALUES ('c','a',null);
INSERT INTO conversation VALUES ('x','a',false), ('y','a',true);
INSERT INTO agent_turn SELECT id,'a','lia',id,'pending',null,'auto' FROM conversation;
UPDATE agent_turn SET state='approved';
UPDATE agent_turn SET state='sent', sent_at=now();
UPDATE agent_turn SET state='sent';
INSERT INTO lead_stage_event VALUES
 ('1','a','l','c','{"id":"lia","name":"interno"}',false,'a','b',now()),
 ('2','a','l','c',null,false,'a','b',now()),
 ('3','a','l','c','{"id":"lia"}',true,'a','b',now());
DO $$ BEGIN
 IF (SELECT count(*) FROM crm_integration_delivery)<>2 OR
    (SELECT count(distinct event) FROM crm_integration_delivery)<>2 OR
    EXISTS(SELECT FROM crm_integration_delivery WHERE hook_id<>1 OR data->>'agentId' IS DISTINCT FROM 'lia' OR data::text LIKE '%interno%')
 THEN RAISE EXCEPTION 'Eventos incorretos'; END IF;
END $$;
ROLLBACK;
