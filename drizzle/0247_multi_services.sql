-- Existing deals remain the single default target for legacy contact-only integrations.
ALTER TABLE lead
  ADD COLUMN is_primary boolean NOT NULL DEFAULT true,
  ADD COLUMN deal_title text,
  ADD COLUMN service_name text,
  ADD COLUMN deal_cycle text NOT NULL DEFAULT 'once' CHECK (deal_cycle IN ('once','monthly')),
  ADD COLUMN deal_owner_id text REFERENCES member(id) ON DELETE SET NULL,
  ADD COLUMN deal_request_id text,
  ADD COLUMN portal_shared boolean NOT NULL DEFAULT false,
  ADD COLUMN service_state text NOT NULL DEFAULT 'active' CHECK (service_state IN ('active','paused','ended'));
--> statement-breakpoint
CREATE UNIQUE INDEX lead_primary_tmp ON lead(contact_id) WHERE is_primary;
--> statement-breakpoint
DROP INDEX lead_contact_uq;
--> statement-breakpoint
ALTER INDEX lead_primary_tmp RENAME TO lead_contact_uq;
--> statement-breakpoint
CREATE UNIQUE INDEX lead_org_request_uq ON lead(organization_id,deal_request_id);
--> statement-breakpoint
CREATE UNIQUE INDEX lead_org_contact_id_uq ON lead(organization_id,contact_id,id);
--> statement-breakpoint
ALTER TABLE crm_proposal ADD COLUMN lead_id text,
  ADD CONSTRAINT crm_proposal_deal_fk FOREIGN KEY(organization_id,contact_id,lead_id)
  REFERENCES lead(organization_id,contact_id,id) ON DELETE SET NULL (lead_id);
--> statement-breakpoint
CREATE INDEX crm_proposal_deal_idx ON crm_proposal(organization_id,contact_id,lead_id);
--> statement-breakpoint
ALTER TABLE commerce_contract ADD COLUMN lead_id text,
  ADD CONSTRAINT commerce_contract_deal_fk FOREIGN KEY(organization_id,contact_id,lead_id)
  REFERENCES lead(organization_id,contact_id,id) ON DELETE SET NULL (lead_id);
--> statement-breakpoint
CREATE INDEX commerce_contract_deal_idx ON commerce_contract(organization_id,contact_id,lead_id);
--> statement-breakpoint
ALTER TABLE customer_portal_request ADD COLUMN lead_id text,
  ADD CONSTRAINT customer_portal_request_deal_fk FOREIGN KEY(organization_id,contact_id,lead_id)
  REFERENCES lead(organization_id,contact_id,id) ON DELETE SET NULL (lead_id);
--> statement-breakpoint
CREATE INDEX customer_portal_request_deal_idx ON customer_portal_request(organization_id,contact_id,lead_id);
--> statement-breakpoint
-- Only retain the previous implicit relationship if a deal existed at proposal creation.
UPDATE crm_proposal p SET lead_id=l.id FROM lead l
WHERE p.organization_id=l.organization_id AND p.contact_id=l.contact_id AND l.is_primary
  AND l.created_at AT TIME ZONE 'UTC' <= p.created_at;
--> statement-breakpoint
CREATE FUNCTION lead_clear_service_sharing() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.removed_from_funnel_at IS NOT NULL OR NEW.stage_id IS DISTINCT FROM OLD.stage_id
     OR NEW.service_name IS DISTINCT FROM OLD.service_name OR NEW.contact_id IS DISTINCT FROM OLD.contact_id THEN
    NEW.portal_shared := false;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER lead_clear_service_sharing BEFORE UPDATE OF stage_id,removed_from_funnel_at,contact_id,service_name ON lead
FOR EACH ROW EXECUTE FUNCTION lead_clear_service_sharing();
