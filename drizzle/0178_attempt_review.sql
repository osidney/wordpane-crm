ALTER TABLE prospect_cadence_execution
  ADD COLUMN review_revision integer NOT NULL DEFAULT 0,
  ADD COLUMN review_result text CHECK(review_result IN ('answered','unanswered','objection')),
  ADD COLUMN objection text CHECK(objection IN ('price','timing','fit','trust','other')),
  ADD COLUMN assisted_by text,
  ADD COLUMN assistant_name text,
  ADD COLUMN reviewed_by text,
  ADD COLUMN reviewed_at timestamptz,
  ADD COLUMN linked_lead text,
  ADD CONSTRAINT cadence_review_consistent CHECK (
    (objection IS NOT NULL) = (review_result IS NOT DISTINCT FROM 'objection')
    AND (assisted_by IS NULL) = (assistant_name IS NULL)
  );
--> statement-breakpoint
CREATE FUNCTION crm_record_cadence_lead() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 SELECT lead_id INTO NEW.linked_lead FROM prospect_company
 WHERE id=NEW.company_id AND organization_id=NEW.organization_id;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER record_cadence_lead BEFORE INSERT ON prospect_cadence_execution
 FOR EACH ROW EXECUTE FUNCTION crm_record_cadence_lead();
--> statement-breakpoint
CREATE INDEX cadence_metrics ON prospect_cadence_execution(organization_id,created_at DESC);
