-- One cursor per originating comment, independent of other activations.
ALTER TABLE instagram_automation_event
  ADD COLUMN flow_cursor integer NOT NULL DEFAULT 0,
  ADD COLUMN flow_updated_at timestamptz,
  ADD COLUMN flow_busy boolean NOT NULL DEFAULT false;
