CREATE TABLE crm_access_profile (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 32),
  description text NOT NULL DEFAULT '' CHECK(length(description) <= 140),
  policy jsonb NOT NULL,
  version integer NOT NULL DEFAULT 1
);
--> statement-breakpoint
CREATE UNIQUE INDEX crm_profile_name ON crm_access_profile (organization_id, lower(name));
--> statement-breakpoint
-- NULL preserva tanto as políticas individuais quanto os padrões do papel.
ALTER TABLE member ADD COLUMN crm_profile_id text,
  ADD COLUMN crm_access_revision integer NOT NULL DEFAULT 1;
--> statement-breakpoint
CREATE INDEX crm_profile_members ON member(organization_id,crm_profile_id) WHERE crm_profile_id IS NOT NULL;
--> statement-breakpoint
ALTER TABLE team_invite_link ADD COLUMN crm_assignment jsonb;
--> statement-breakpoint
ALTER TABLE crm_settings_activity ADD COLUMN access_event boolean NOT NULL DEFAULT false;
--> statement-breakpoint
CREATE INDEX crm_access_activity ON crm_settings_activity(organization_id,id DESC) WHERE access_event;
--> statement-breakpoint
CREATE FUNCTION crm_bump_access_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.crm_access_revision := OLD.crm_access_revision + 1;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER crm_access_revision_change BEFORE UPDATE OF role, crm_profile_id, crm_policy, crm_groups ON member
  FOR EACH ROW EXECUTE FUNCTION crm_bump_access_revision();
