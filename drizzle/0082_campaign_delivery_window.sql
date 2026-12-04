ALTER TABLE wa_campaign
  ADD COLUMN last_dispatch_at timestamptz,
  ADD COLUMN dispatch_day date,
  ADD COLUMN dispatch_count integer NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE FUNCTION wa_campaign_slot_open(
  rules jsonb, instant timestamptz, last_attempt timestamptz,
  counted_day date, attempts integer
) RETURNS boolean LANGUAGE sql STABLE AS $$
  WITH local AS (SELECT instant AT TIME ZONE 'America/Sao_Paulo' AS t)
  SELECT rules IS NULL OR (
    (rules->'window' IS NULL OR (
      (rules->'window'->'days') @> jsonb_build_array(extract(isodow from t)::int)
      AND t::time >= (rules->'window'->>'start')::time
      AND t::time < (rules->'window'->>'end')::time
    ))
    AND (last_attempt IS NULL OR instant >= last_attempt + coalesce((rules->>'delaySeconds')::int,0) * interval '1 second')
    AND (rules->>'dailyLimit' IS NULL OR counted_day IS DISTINCT FROM t::date OR attempts < (rules->>'dailyLimit')::int)
  ) FROM local;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION wa_campaign_release_batch_slot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE wa_campaign SET cadence_job_id=NULL,
   cadence_used=CASE
     WHEN NEW.state NOT IN ('sent','uncertain','failed') OR spec->'cadence' IS NULL THEN cadence_used
     WHEN cadence_used+1 >= (spec->'cadence'->>'batchSize')::integer THEN 0
     ELSE cadence_used+1 END,
   cadence_resume_at=CASE
     WHEN NEW.state IN ('sent','uncertain','failed') AND cadence_used+1 >= (spec->'cadence'->>'batchSize')::integer
       THEN clock_timestamp() + (spec->'cadence'->>'pauseMinutes')::integer * interval '1 minute'
     ELSE cadence_resume_at END
 WHERE id=NEW.campaign_id AND cadence_job_id=NEW.id;
 RETURN NEW;
END $$;
