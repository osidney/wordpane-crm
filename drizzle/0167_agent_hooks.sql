CREATE FUNCTION crm_enqueue_agent_activity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE event_key text;
DECLARE event_data jsonb;
BEGIN
  IF TG_TABLE_NAME = 'agent_turn' THEN
    IF NEW.agent IS NULL OR NEW.sent_at IS NULL OR NEW.state <> 'sent'
      OR OLD.state = 'sent' OR OLD.sent_at IS NOT NULL OR NEW.mode NOT IN ('auto','copilot')
      OR NOT EXISTS (SELECT FROM conversation c WHERE c.id=NEW.conversation_id
        AND c.organization_id=NEW.organization_id AND NOT c.is_test) THEN RETURN NEW; END IF;
    event_key := 'agent.replied';
    event_data := jsonb_build_object('conversationId',NEW.conversation_id,
      'agentId',NEW.agent,'mode',NEW.mode,'sentAt',NEW.sent_at);
  ELSE
    IF NEW.agent_snapshot->>'id' IS NULL OR NEW.approximate
      OR NEW.from_stage_id IS NOT DISTINCT FROM NEW.to_stage_id
      OR NOT EXISTS (SELECT FROM contact c WHERE c.organization_id=NEW.organization_id
        AND c.id=NEW.contact_id AND c.archived_at IS NULL) THEN RETURN NEW; END IF;
    event_key := 'agent.stage_changed';
    event_data := jsonb_build_object('leadId',NEW.lead_id,'agentId',NEW.agent_snapshot->>'id',
      'previousStageId',NEW.from_stage_id,'stageId',NEW.to_stage_id,'occurredAt',NEW.occurred_at);
  END IF;
  INSERT INTO crm_integration_delivery(hook_id,event,record_id,data)
    SELECT h.id,event_key,NEW.id::text,event_data FROM crm_integration_hook h
    WHERE h.organization_id=NEW.organization_id AND h.enabled AND event_key=ANY(h.events);
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER crm_hook_agent_reply AFTER UPDATE OF state ON agent_turn
FOR EACH ROW WHEN (NEW.state = 'sent') EXECUTE FUNCTION crm_enqueue_agent_activity();
--> statement-breakpoint
CREATE TRIGGER crm_hook_agent_stage AFTER INSERT ON lead_stage_event
FOR EACH ROW WHEN (NEW.agent_snapshot IS NOT NULL) EXECUTE FUNCTION crm_enqueue_agent_activity();
