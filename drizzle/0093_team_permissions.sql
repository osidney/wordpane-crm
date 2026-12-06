ALTER TABLE member ADD COLUMN crm_policy jsonb;
ALTER TABLE member ADD COLUMN crm_groups uuid[] NOT NULL DEFAULT '{}';
ALTER TABLE conversation ADD COLUMN crm_confidential boolean NOT NULL DEFAULT false;
CREATE INDEX conversation_confidential_org_idx ON conversation(organization_id) WHERE crm_confidential;
CREATE INDEX conversation_org_contact_access_idx ON conversation(organization_id, contact_id);
CREATE TABLE crm_team_group (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  name text NOT NULL,
  UNIQUE(organization_id, name)
);
CREATE TABLE crm_conversation_access (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  conversation_id text NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
  member_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  PRIMARY KEY(conversation_id, member_id)
);
--> statement-breakpoint
CREATE FUNCTION crm_can_read_conversation(
  chat conversation, actor text, access_scope text, can_triage boolean
) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce(chat.assignee_id = actor, false)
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
    )
$$;
--> statement-breakpoint
CREATE FUNCTION crm_can_read_contact(org text, contact_key text, actor text, access_scope text, can_triage boolean)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM contact p WHERE p.organization_id = org AND p.id = contact_key)
    AND NOT EXISTS (
      SELECT 1 FROM conversation c WHERE c.organization_id = org AND c.contact_id = contact_key
        AND NOT c.is_test AND NOT crm_can_read_conversation(c, actor, access_scope, can_triage)
    )
$$;
--> statement-breakpoint
CREATE FUNCTION crm_can_read_link(org text, kind text, record_key text, actor text, access_scope text, can_triage boolean)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT CASE kind
    WHEN 'conversation' THEN EXISTS (SELECT 1 FROM conversation c WHERE c.organization_id = org AND c.id = record_key AND NOT c.is_test AND crm_can_read_conversation(c, actor, access_scope, can_triage))
    WHEN 'message' THEN EXISTS (
      SELECT 1 FROM message m JOIN conversation c ON c.id = m.conversation_id AND c.organization_id = m.organization_id
      WHERE m.organization_id = org AND m.id = record_key AND NOT c.is_test AND crm_can_read_conversation(c, actor, access_scope, can_triage)
    )
    WHEN 'contact' THEN crm_can_read_contact(org, record_key, actor, access_scope, can_triage)
    WHEN 'lead' THEN EXISTS (SELECT 1 FROM lead l WHERE l.organization_id = org AND l.id = record_key AND crm_can_read_contact(org, l.contact_id, actor, access_scope, can_triage))
    WHEN 'booking' THEN EXISTS (
      SELECT 1 FROM booking b WHERE b.organization_id = org AND b.id = record_key AND NOT b.is_test AND b.reminder_email IS NULL
        AND (b.contact_id IS NULL OR crm_can_read_contact(org, b.contact_id, actor, access_scope, can_triage))
        AND (b.conversation_id IS NULL OR EXISTS (
          SELECT 1 FROM conversation c WHERE c.organization_id = org AND c.id = b.conversation_id
            AND NOT c.is_test AND crm_can_read_conversation(c, actor, access_scope, can_triage)
        ))
    )
    ELSE false
  END
$$;
--> statement-breakpoint
CREATE FUNCTION crm_can_read_task(task crm_task, actor text, access_scope text, can_triage boolean, allowed_kinds text[])
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM (
      SELECT jsonb_array_elements(task.links) AS link
      UNION ALL
      SELECT jsonb_array_elements(p.links) FROM crm_task p WHERE p.organization_id = task.organization_id AND p.id = task.parent_id
    ) refs
    WHERE NOT (coalesce(link->>'kind', '') = ANY(allowed_kinds)
      AND (access_scope = '' OR crm_can_read_link(task.organization_id, link->>'kind', link->>'id', actor, access_scope, can_triage)))
  )
$$;
