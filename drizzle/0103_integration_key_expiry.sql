ALTER TABLE api_key ADD COLUMN expires_at timestamp;
--> statement-breakpoint
CREATE TABLE crm_integration_request (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  credential_name text NOT NULL,
  credential_type text NOT NULL CHECK (credential_type IN ('llave', 'oauth')),
  actor_id text REFERENCES "user"(id) ON DELETE SET NULL,
  method text NOT NULL,
  endpoint text NOT NULL,
  status integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX crm_integration_request_recent ON crm_integration_request (organization_id, id DESC);
--> statement-breakpoint
CREATE INDEX crm_integration_request_age ON crm_integration_request (created_at);
--> statement-breakpoint
CREATE TABLE crm_integration_hook (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  name text NOT NULL,
  url text NOT NULL,
  secret jsonb NOT NULL,
  events text[] NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE crm_integration_delivery (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hook_id uuid NOT NULL REFERENCES crm_integration_hook(id) ON DELETE CASCADE,
  event text NOT NULL,
  record_id text NOT NULL,
  data jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  attempts integer NOT NULL DEFAULT 0,
  next_attempt timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  lease uuid,
  http_status integer
);
--> statement-breakpoint
CREATE INDEX crm_integration_delivery_queue ON crm_integration_delivery(next_attempt) WHERE status='pending';
--> statement-breakpoint
CREATE INDEX crm_integration_delivery_hook ON crm_integration_delivery(hook_id, created_at DESC);
--> statement-breakpoint
CREATE FUNCTION crm_enqueue_integration_delivery() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE event_key text;
DECLARE event_data jsonb;
BEGIN
  IF TG_TABLE_NAME = 'crm_proposal' THEN
    IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'accepted' THEN
      event_key := 'proposal.accepted';
      event_data := jsonb_build_object('contactId', NEW.contact_id, 'totalCents', NEW.total_cents);
    END IF;
  ELSIF TG_TABLE_NAME = 'lead' THEN
    IF NEW.stage_id IS DISTINCT FROM OLD.stage_id AND EXISTS (
      SELECT 1 FROM contact c WHERE c.id=NEW.contact_id AND c.organization_id=NEW.organization_id AND c.archived_at IS NULL
    ) THEN
      event_key := 'lead.stage_changed';
      event_data := jsonb_build_object('contactId', NEW.contact_id, 'stageId', NEW.stage_id, 'previousStageId', OLD.stage_id);
    END IF;
  ELSIF TG_TABLE_NAME = 'contact' THEN
    IF NEW.archived_at IS NOT NULL THEN RETURN NEW; END IF;
    event_key := 'contact.created';
    event_data := '{}'::jsonb;
  END IF;
  IF event_key IS NOT NULL THEN
    INSERT INTO crm_integration_delivery(hook_id,event,record_id,data)
      SELECT h.id,event_key,NEW.id::text,event_data FROM crm_integration_hook h
      WHERE h.organization_id=NEW.organization_id AND h.enabled AND event_key=ANY(h.events);
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER crm_hook_contact AFTER INSERT ON contact
FOR EACH ROW EXECUTE FUNCTION crm_enqueue_integration_delivery();
--> statement-breakpoint
CREATE TRIGGER crm_hook_lead_stage AFTER UPDATE OF stage_id ON lead
FOR EACH ROW EXECUTE FUNCTION crm_enqueue_integration_delivery();
--> statement-breakpoint
CREATE TRIGGER crm_hook_proposal_status AFTER UPDATE OF status ON crm_proposal
FOR EACH ROW EXECUTE FUNCTION crm_enqueue_integration_delivery();
--> statement-breakpoint
ALTER TABLE agent_profile ADD COLUMN playbook jsonb NOT NULL DEFAULT '{}'::jsonb;
--> statement-breakpoint
ALTER TABLE oauth_grant ADD COLUMN integration_permissions jsonb;
