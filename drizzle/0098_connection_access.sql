CREATE TABLE crm_connection_access (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  connection_key text NOT NULL,
  PRIMARY KEY (organization_id,connection_key)
);
--> statement-breakpoint
CREATE TABLE crm_connection_user (
  organization_id text NOT NULL,
  connection_key text NOT NULL,
  member_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id,connection_key)
    REFERENCES crm_connection_access(organization_id,connection_key) ON DELETE CASCADE,
  PRIMARY KEY (organization_id,connection_key,member_id)
);
--> statement-breakpoint
CREATE FUNCTION crm_contact_connection(channel text, identity text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE WHEN channel='whatsapp' AND identity LIKE 'form:%' THEN NULL
              WHEN channel='whatsapp' AND identity LIKE 'prospect-email:%' THEN NULL
              WHEN channel='whatsapp' THEN 'whatsapp:' || coalesce(substring(identity from '^uazacct:([a-zA-Z0-9_-]+):'),'principal')
              ELSE channel || ':principal'
         END
$$;
--> statement-breakpoint
CREATE FUNCTION crm_can_use_connection(org text, connection text, actor text) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT connection IS NULL
    OR NOT EXISTS (SELECT 1 FROM crm_connection_access a WHERE a.organization_id=org AND a.connection_key=connection)
    OR EXISTS (SELECT 1 FROM member m
               WHERE m.organization_id=org AND m.id=actor AND (m.role='owner' OR EXISTS (
                 SELECT 1 FROM crm_connection_user g WHERE g.organization_id=org
                   AND g.connection_key=connection AND g.member_id=m.id
               )))
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION crm_can_read_conversation(
  chat conversation, actor text, access_scope text, can_triage boolean
) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM contact p WHERE p.organization_id = chat.organization_id AND p.id = chat.contact_id
      AND crm_can_use_connection(chat.organization_id,crm_contact_connection(p.channel,p.wa_identity),actor)
  ) AND (coalesce(chat.assignee_id = actor, false)
    OR EXISTS (
      SELECT 1 FROM crm_conversation_access grant_row
      WHERE grant_row.organization_id = chat.organization_id
        AND grant_row.conversation_id = chat.id AND grant_row.member_id = actor
    )
    OR (
      NOT chat.crm_confidential AND (
        (access_scope = 'all' AND (chat.assignee_id IS NOT NULL OR can_triage))
        OR (can_triage AND chat.assignee_id IS NULL)
        OR (
          access_scope = 'team' AND EXISTS (
            SELECT 1 FROM member a JOIN member b
              ON a.organization_id = b.organization_id AND a.crm_groups && b.crm_groups
            WHERE a.organization_id = chat.organization_id AND a.id = actor AND b.id = chat.assignee_id
          )
        )
      )
    ))
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION crm_can_read_contact(org text, contact_key text, actor text, access_scope text, can_triage boolean)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM contact p WHERE p.organization_id = org AND p.id = contact_key
      AND crm_can_use_connection(org,crm_contact_connection(p.channel,p.wa_identity),actor))
    AND NOT EXISTS (
      SELECT 1 FROM conversation c WHERE c.organization_id = org AND c.contact_id = contact_key
        AND NOT c.is_test AND NOT crm_can_read_conversation(c, actor, access_scope, can_triage)
    )
$$;
