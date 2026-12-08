CREATE OR REPLACE FUNCTION crm_can_read_link(org text, kind text, record_key text, actor text, access_scope text, can_triage boolean)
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
    WHEN 'project' THEN EXISTS (
      SELECT 1 FROM agency_project p
      JOIN settings_module installed ON installed.organization_id = p.organization_id AND installed.module = 'projects'
      WHERE p.organization_id = org AND p.id::text = record_key
    )
    WHEN 'projectMilestone' THEN EXISTS (
      SELECT 1 FROM project_milestone step
      JOIN settings_module installed ON installed.organization_id = step.organization_id AND installed.module = 'projects'
      WHERE step.organization_id = org AND step.id::text = record_key
    )
    ELSE false
  END
$$;
