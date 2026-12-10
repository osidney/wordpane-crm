CREATE TABLE crm_sla_settings (
  organization_id text PRIMARY KEY REFERENCES organization(id) ON DELETE CASCADE,
  config jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE crm_sla_boundary (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  conversation_id text NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
  occurred_at timestamp NOT NULL,
  kind text NOT NULL CHECK (kind IN ('handoff','closed')),
  PRIMARY KEY (organization_id, conversation_id, occurred_at, kind)
);
--> statement-breakpoint
CREATE FUNCTION crm_record_sla_boundary() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.is_test OR NOT EXISTS (SELECT 1 FROM settings_module
      WHERE organization_id = NEW.organization_id AND module = 'sla') THEN
    RETURN NEW;
  END IF;
  IF NEW.handoff_at IS NOT NULL AND NEW.handoff_at IS DISTINCT FROM OLD.handoff_at
      AND NEW.handoff_reason IS DISTINCT FROM 'manual_reply' THEN
    INSERT INTO crm_sla_boundary VALUES (NEW.organization_id, NEW.id, NEW.handoff_at, 'handoff')
    ON CONFLICT DO NOTHING;
  END IF;
  IF NEW.archived AND NOT OLD.archived THEN
    INSERT INTO crm_sla_boundary VALUES (NEW.organization_id, NEW.id, timezone('UTC', statement_timestamp()), 'closed')
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER crm_sla_conversation_boundary
AFTER UPDATE OF handoff_at, archived ON conversation
FOR EACH ROW EXECUTE FUNCTION crm_record_sla_boundary();
