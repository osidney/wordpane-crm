ALTER TABLE crm_proposal
  ADD COLUMN opened_at timestamptz,
  ADD COLUMN followup_days smallint DEFAULT 2 CHECK (followup_days BETWEEN 1 AND 30),
  ADD COLUMN followup_done_at timestamptz,
  ADD COLUMN notice_seen integer NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE TABLE crm_proposal_revision (
  id bigserial PRIMARY KEY,
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  proposal_id uuid NOT NULL REFERENCES crm_proposal(id) ON DELETE CASCADE,
  saved_at timestamptz NOT NULL DEFAULT now(),
  document jsonb NOT NULL
);
--> statement-breakpoint
CREATE INDEX proposal_revision_latest ON crm_proposal_revision(organization_id,proposal_id,id DESC);
--> statement-breakpoint
CREATE FUNCTION proposal_commercial_terms(p crm_proposal) RETURNS jsonb LANGUAGE sql STABLE AS $$
 SELECT jsonb_build_object('title',p.title,'totalCents',p.total_cents,'validUntil',p.valid_until,
  'dueDate',p.due_date,'billingType',p.billing_type,'items',data.body->'items',
  'description',data.body->'description','deliveryTerms',data.body->'deliveryTerms','terms',data.body->'terms')
 FROM (SELECT CASE WHEN jsonb_typeof(p.content)='string' THEN (p.content #>> '{}')::jsonb ELSE p.content END AS body) data
$$;
--> statement-breakpoint
INSERT INTO crm_proposal_revision(organization_id,proposal_id,saved_at,document)
 SELECT organization_id,id,updated_at,proposal_commercial_terms(p) FROM crm_proposal p;
--> statement-breakpoint
CREATE FUNCTION record_proposal_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' OR proposal_commercial_terms(NEW) IS DISTINCT FROM proposal_commercial_terms(OLD) THEN
   INSERT INTO crm_proposal_revision(organization_id,proposal_id,document)
   VALUES (NEW.organization_id,NEW.id,proposal_commercial_terms(NEW));
 END IF;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER crm_proposal_history AFTER INSERT OR UPDATE OF title,content,total_cents,valid_until,due_date,billing_type
 ON crm_proposal FOR EACH ROW EXECUTE FUNCTION record_proposal_revision();
--> statement-breakpoint
CREATE INDEX proposal_owner_notices ON crm_proposal(organization_id,created_by) WHERE status='published' OR (status='accepted' AND (notice_seen & 4)=0);
--> statement-breakpoint
-- Existing acceptances are history, not new alerts.
UPDATE crm_proposal SET notice_seen=4 WHERE status='accepted';
--> statement-breakpoint
CREATE VIEW crm_proposal_return AS
 SELECT p.organization_id,p.id,
   greatest((f.proposal_sent_at AT TIME ZONE 'America/Sao_Paulo')::date,p.valid_until - p.followup_days::int) AS return_on
 FROM crm_proposal p JOIN crm_proposal_fulfillment f ON f.proposal_id=p.id AND f.organization_id=p.organization_id
 WHERE p.status='published' AND f.proposal_sent_at IS NOT NULL AND p.followup_days IS NOT NULL
 AND p.followup_done_at IS NULL AND (f.proposal_sent_at AT TIME ZONE 'America/Sao_Paulo')::date < p.valid_until;
