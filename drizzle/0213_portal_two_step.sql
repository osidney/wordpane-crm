ALTER TABLE customer_portal_member
  ADD COLUMN two_step boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT customer_portal_two_step_password CHECK (NOT two_step OR password_hash IS NOT NULL);
