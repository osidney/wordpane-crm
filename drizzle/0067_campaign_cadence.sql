ALTER TABLE wa_campaign
 ADD COLUMN cadence_job_id uuid,
 ADD COLUMN cadence_used integer NOT NULL DEFAULT 0,
 ADD COLUMN cadence_resume_at timestamptz;
--> statement-breakpoint
CREATE FUNCTION wa_campaign_release_batch_slot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE wa_campaign SET cadence_job_id=NULL,
   cadence_used=CASE
     WHEN NEW.state NOT IN ('sent','uncertain') OR spec->'cadence' IS NULL THEN cadence_used
     WHEN cadence_used+1 >= (spec->'cadence'->>'batchSize')::integer THEN 0
     ELSE cadence_used+1 END,
   cadence_resume_at=CASE
     WHEN NEW.state IN ('sent','uncertain') AND cadence_used+1 >= (spec->'cadence'->>'batchSize')::integer
       THEN clock_timestamp() + (spec->'cadence'->>'pauseMinutes')::integer * interval '1 minute'
     ELSE cadence_resume_at END
 WHERE id=NEW.campaign_id AND cadence_job_id=NEW.id;
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER wa_campaign_batch_slot AFTER UPDATE OF state ON wa_campaign_job
 FOR EACH ROW WHEN (OLD.state='sending' AND NEW.state<>'sending')
 EXECUTE FUNCTION wa_campaign_release_batch_slot();
