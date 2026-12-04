ALTER TABLE scheduled_chat ADD COLUMN follow_proposal uuid REFERENCES crm_proposal(id) ON DELETE CASCADE;
--> statement-breakpoint
DROP INDEX follow_pending;
--> statement-breakpoint
CREATE UNIQUE INDEX follow_pending ON scheduled_chat(follow_lead) WHERE status='pending' AND follow_lead IS NOT NULL AND follow_proposal IS NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX proposal_follow_pending ON scheduled_chat(follow_proposal) WHERE status='pending' AND follow_proposal IS NOT NULL;
--> statement-breakpoint
CREATE FUNCTION cancel_accepted_proposal_follow() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE scheduled_chat SET status='cancelled', detail='Proposta aceita.' WHERE follow_proposal=NEW.id AND status='pending';
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER proposal_accepted_follow AFTER UPDATE OF status ON crm_proposal FOR EACH ROW WHEN (NEW.status='accepted' AND OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION cancel_accepted_proposal_follow();
