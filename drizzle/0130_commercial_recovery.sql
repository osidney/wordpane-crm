CREATE TABLE commercial_recovery (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  lead_id text NOT NULL REFERENCES lead(id) ON DELETE CASCADE,
  conversation_id text NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('quote', 'expiry', 'payment')),
  source_id text NOT NULL,
  proposal_id uuid REFERENCES crm_proposal(id) ON DELETE SET NULL,
  draft text NOT NULL,
  sending boolean NOT NULL DEFAULT false,
  sent_at timestamptz,
  message_id text REFERENCES message(id) ON DELETE SET NULL,
  UNIQUE (organization_id, kind, source_id)
);
--> statement-breakpoint
CREATE INDEX commercial_recovery_report ON commercial_recovery(organization_id, sent_at) WHERE sent_at IS NOT NULL;
--> statement-breakpoint
ALTER TABLE asaas_charge ADD COLUMN payment_confirmed_at timestamptz;
--> statement-breakpoint
CREATE FUNCTION track_asaas_recovery_payment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.payment_status IN ('RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH', 'DUNNING_RECEIVED') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.payment_confirmed_at := now();
    ELSIF OLD.payment_status IS NULL OR OLD.payment_status NOT IN ('RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH', 'DUNNING_RECEIVED') THEN
      NEW.payment_confirmed_at := now();
    ELSE
      NEW.payment_confirmed_at := OLD.payment_confirmed_at;
    END IF;
  ELSE
    NEW.payment_confirmed_at := NULL;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER asaas_recovery_payment_time BEFORE INSERT OR UPDATE OF payment_status ON asaas_charge
FOR EACH ROW EXECUTE FUNCTION track_asaas_recovery_payment();
