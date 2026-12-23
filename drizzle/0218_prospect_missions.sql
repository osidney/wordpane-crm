ALTER TABLE prospect_outreach
  DROP CONSTRAINT prospect_specialist_review,
  ADD CONSTRAINT prospect_specialist_assignment CHECK (
    (specialist_id IS NULL AND specialist_name IS NULL AND specialist_revision IS NULL)
    OR (specialist_id IS NOT NULL AND specialist_name IS NOT NULL
        AND specialist_revision IS NOT NULL AND specialist_revision > 0 AND mode IN ('review','auto'))
  );
--> statement-breakpoint
ALTER TABLE prospect_search ADD COLUMN recurrence_problem text;
