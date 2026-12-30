ALTER TABLE "calendar_settings"
  ADD COLUMN IF NOT EXISTS "google_visibility" text NOT NULL DEFAULT 'busy'
  CHECK ("google_visibility" IN ('busy', 'public', 'hidden'));
