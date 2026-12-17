ALTER TABLE prospect_outreach
  ADD COLUMN specialist_id text,
  ADD COLUMN specialist_name text,
  ADD COLUMN specialist_revision integer,
  ADD CONSTRAINT prospect_specialist_review CHECK (
    (specialist_id IS NULL AND specialist_name IS NULL AND specialist_revision IS NULL)
    OR (specialist_id IS NOT NULL AND specialist_name IS NOT NULL
        AND specialist_revision IS NOT NULL AND specialist_revision > 0 AND mode = 'review')
  );
