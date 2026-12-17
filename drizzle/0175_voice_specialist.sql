ALTER TABLE crm_voice_pilot
  ADD COLUMN specialist_id text,
  ADD COLUMN specialist_revision integer,
  ADD CONSTRAINT crm_voice_pilot_specialist CHECK (
    (specialist_id IS NULL AND specialist_revision IS NULL)
    OR (specialist_id IS NOT NULL AND specialist_revision IS NOT NULL AND specialist_revision > 0)
  );
