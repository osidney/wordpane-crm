CREATE OR REPLACE FUNCTION crm_can_read_task(task crm_task, actor text, access_scope text, can_triage boolean, allowed_kinds text[])
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM (
      SELECT jsonb_array_elements(task.links) AS link
      UNION ALL
      SELECT jsonb_array_elements(p.links) FROM crm_task p WHERE p.organization_id = task.organization_id AND p.id = task.parent_id
    ) refs
    WHERE NOT (coalesce(link->>'kind', '') = ANY(allowed_kinds)
      AND CASE WHEN link->>'kind' = 'nativeMail' THEN EXISTS (
        SELECT 1 FROM crm_mail_message msg
        JOIN crm_mailbox box ON box.id = msg.mailbox_id AND box.active
        JOIN settings_module installed ON installed.organization_id = box.organization_id AND installed.module = 'mailbox'
        JOIN crm_mailbox_member acl ON acl.mailbox_id = box.id
        WHERE msg.id = link->>'id' AND box.organization_id = task.organization_id
          AND msg.state IN ('received','sent') AND acl.member_id = actor
      )
      ELSE (access_scope = '' OR crm_can_read_link(task.organization_id, link->>'kind', link->>'id', actor, access_scope, can_triage))
      END)
  )
$$;
