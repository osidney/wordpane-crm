CREATE TABLE team_invite_link (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  inviter_id text NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  name text NOT NULL,
  email text NOT NULL CHECK (email = lower(email)),
  token_hash text NOT NULL UNIQUE,
  created_at timestamp NOT NULL DEFAULT now(),
  expires_at timestamp NOT NULL,
  UNIQUE (organization_id, email)
);
--> statement-breakpoint
CREATE INDEX team_invite_link_creator ON team_invite_link (inviter_id);
--> statement-breakpoint
CREATE FUNCTION revoke_team_invite_links() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM team_invite_link WHERE inviter_id = OLD.id;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER team_invite_creator_changed
AFTER UPDATE OF role, organization_id, user_id ON member
FOR EACH ROW WHEN (
  OLD.role = 'owner' AND
  (NEW.role <> 'owner' OR NEW.organization_id <> OLD.organization_id OR NEW.user_id <> OLD.user_id)
)
EXECUTE FUNCTION revoke_team_invite_links();
