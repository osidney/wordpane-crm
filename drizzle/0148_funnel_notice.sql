-- Only the current entry is actionable. Receipt notices follow the pending link.
CREATE TABLE funnel_notice (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  lead_id text UNIQUE REFERENCES lead(id) ON DELETE CASCADE,
  hook_id text,
  fingerprint text,
  arrived_at timestamp NOT NULL DEFAULT now(),
  seen_by text[] NOT NULL DEFAULT '{}',
  FOREIGN KEY (hook_id, fingerprint) REFERENCES form_receipt(hook_id, fingerprint) ON DELETE CASCADE,
  UNIQUE (hook_id, fingerprint),
  CHECK ((lead_id IS NULL) = (hook_id IS NOT NULL) AND (hook_id IS NULL) = (fingerprint IS NULL))
);
--> statement-breakpoint
CREATE INDEX funnel_notice_recent ON funnel_notice(organization_id, arrived_at DESC);
--> statement-breakpoint
CREATE FUNCTION crm_funnel_notice() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.removed_from_funnel_at IS NOT NULL THEN
      DELETE FROM funnel_notice WHERE organization_id=NEW.organization_id AND lead_id=NEW.id;
      RETURN NEW;
    END IF;
    IF OLD.removed_from_funnel_at IS NULL AND
      (OLD.stage_id = NEW.stage_id OR EXISTS (
        SELECT 1 FROM pipeline_stage a JOIN pipeline_stage b
          ON b.organization_id=a.organization_id AND b.funnel_id=a.funnel_id
        WHERE a.organization_id=NEW.organization_id AND a.id=OLD.stage_id AND b.id=NEW.stage_id
      )) THEN RETURN NEW; END IF;
  END IF;
  IF NEW.removed_from_funnel_at IS NULL THEN
    INSERT INTO funnel_notice(organization_id,lead_id) VALUES(NEW.organization_id,NEW.id)
    ON CONFLICT(lead_id) DO UPDATE SET id=excluded.id, arrived_at=excluded.arrived_at, seen_by='{}';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER funnel_notice_entry AFTER INSERT OR UPDATE OF stage_id,removed_from_funnel_at ON lead
FOR EACH ROW EXECUTE FUNCTION crm_funnel_notice();
--> statement-breakpoint
CREATE FUNCTION crm_review_notice() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.review IS NULL THEN
    DELETE FROM funnel_notice WHERE organization_id=NEW.organization_id AND hook_id=NEW.hook_id AND fingerprint=NEW.fingerprint;
  ELSE
    INSERT INTO funnel_notice(organization_id,hook_id,fingerprint,arrived_at)
      VALUES(NEW.organization_id,NEW.hook_id,NEW.fingerprint,NEW.created_at)
      ON CONFLICT(hook_id,fingerprint) DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER funnel_notice_review AFTER INSERT OR UPDATE OF review ON form_receipt
FOR EACH ROW EXECUTE FUNCTION crm_review_notice();
--> statement-breakpoint
INSERT INTO funnel_notice(organization_id,hook_id,fingerprint,arrived_at)
SELECT organization_id,hook_id,fingerprint,created_at FROM form_receipt WHERE review IS NOT NULL;
