ALTER TABLE prospect_company
  ADD COLUMN cadence_owner text REFERENCES member ON DELETE SET NULL,
  ADD COLUMN cadence_revision integer NOT NULL DEFAULT 0,
  ADD COLUMN cadence_steps jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(cadence_steps) = 'array' AND jsonb_array_length(cadence_steps) <= 12);
