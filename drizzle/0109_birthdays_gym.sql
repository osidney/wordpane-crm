ALTER TABLE contact ADD COLUMN birthday_key smallint
  CHECK (birthday_key IS NULL OR (birthday_key / 100 BETWEEN 1 AND 12 AND birthday_key % 100 BETWEEN 1 AND 31));
--> statement-breakpoint
CREATE INDEX contact_birthday ON contact(organization_id,birthday_key) WHERE birthday_key IS NOT NULL AND archived_at IS NULL;
--> statement-breakpoint
CREATE TABLE birthday_settings (
  organization_id text PRIMARY KEY REFERENCES organization(id) ON DELETE CASCADE,
  spec jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE birthday_event (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  contact_id text NOT NULL REFERENCES contact(id) ON DELETE CASCADE,
  event_year smallint NOT NULL,
  local_day date NOT NULL,
  state text NOT NULL CHECK (state IN ('processing','sent','task','skipped','failed','uncertain')),
  task_id uuid REFERENCES crm_task(id) ON DELETE SET NULL,
  message_id text,
  detail text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,contact_id,event_year)
);
--> statement-breakpoint
CREATE INDEX birthday_event_recent ON birthday_event(organization_id,updated_at DESC);
--> statement-breakpoint
CREATE TABLE gym_unit (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  address text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (organization_id,id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX gym_unit_name ON gym_unit(organization_id,lower(name));
--> statement-breakpoint
CREATE TABLE gym_plan (
  organization_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  unit_id uuid NOT NULL,
  name text NOT NULL,
  price_cents integer NOT NULL CHECK(price_cents>0),
  cycle text NOT NULL CHECK(cycle IN ('MONTHLY','QUARTERLY','SEMIANNUALLY','YEARLY')),
  active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (organization_id,id),
  UNIQUE (organization_id,unit_id,id),
  FOREIGN KEY (organization_id,unit_id) REFERENCES gym_unit(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX gym_plan_name ON gym_plan(organization_id,unit_id,lower(name));
--> statement-breakpoint
CREATE TABLE gym_membership (
  organization_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  unit_id uuid NOT NULL,
  plan_id uuid NOT NULL,
  contact_id text NOT NULL REFERENCES contact(id) ON DELETE CASCADE,
  lead_id text REFERENCES lead(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused','ended')),
  start_date date NOT NULL,
  end_date date,
  price_cents integer NOT NULL CHECK(price_cents>0),
  cycle text NOT NULL CHECK(cycle IN ('MONTHLY','QUARTERLY','SEMIANNUALLY','YEARLY')),
  billing_id uuid REFERENCES recurring_billing(id) ON DELETE SET NULL,
  billing_due date,
  billing_environment text CHECK(billing_environment IN ('sandbox','production')),
  billing_type text CHECK(billing_type IN ('PIX','BOLETO','CREDIT_CARD','UNDEFINED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(end_date IS NULL OR end_date>=start_date),
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,unit_id,plan_id) REFERENCES gym_plan(organization_id,unit_id,id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX gym_membership_current ON gym_membership(organization_id,unit_id,contact_id) WHERE status IN ('active','paused');
--> statement-breakpoint
CREATE INDEX gym_membership_contact ON gym_membership(organization_id,contact_id);
--> statement-breakpoint
CREATE TABLE gym_class (
  organization_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  unit_id uuid NOT NULL,
  title text NOT NULL,
  instructor text NOT NULL DEFAULT '',
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  capacity smallint NOT NULL CHECK(capacity BETWEEN 1 AND 500),
  allow_trial boolean NOT NULL DEFAULT false,
  cancelled boolean NOT NULL DEFAULT false,
  checkin_key uuid NOT NULL DEFAULT gen_random_uuid(),
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,unit_id) REFERENCES gym_unit(organization_id,id),
  CHECK (ends_at>starts_at)
);
--> statement-breakpoint
CREATE INDEX gym_class_schedule ON gym_class(organization_id,starts_at);
--> statement-breakpoint
CREATE TABLE gym_reservation (
  organization_id text NOT NULL,
  class_id uuid NOT NULL,
  contact_id text NOT NULL REFERENCES contact(id) ON DELETE CASCADE,
  trial boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'booked' CHECK(status IN ('booked','present','no_show','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  checked_at timestamptz,
  followup_id uuid REFERENCES crm_task(id) ON DELETE SET NULL,
  PRIMARY KEY (organization_id,class_id,contact_id),
  FOREIGN KEY (organization_id,class_id) REFERENCES gym_class(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX gym_reservation_contact ON gym_reservation(organization_id,contact_id,class_id);
--> statement-breakpoint
CREATE TABLE gym_visit (
  organization_id text NOT NULL,
  unit_id uuid NOT NULL,
  contact_id text NOT NULL REFERENCES contact(id) ON DELETE CASCADE,
  visit_day date NOT NULL,
  checked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,unit_id,contact_id,visit_day),
  FOREIGN KEY (organization_id,unit_id) REFERENCES gym_unit(organization_id,id)
);
--> statement-breakpoint
CREATE TABLE gym_trial_booking (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  booking_id text NOT NULL REFERENCES booking(id) ON DELETE CASCADE,
  followup_id uuid REFERENCES crm_task(id) ON DELETE SET NULL,
  PRIMARY KEY (organization_id,booking_id)
);
--> statement-breakpoint
CREATE FUNCTION gym_trial_absence() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  trial gym_trial_booking%ROWTYPE;
  owner_id text;
  contact_name text;
  task_id uuid;
BEGIN
  SELECT * INTO trial FROM gym_trial_booking
    WHERE organization_id=NEW.organization_id AND booking_id=NEW.id FOR UPDATE;
  IF NOT FOUND OR trial.followup_id IS NOT NULL OR NEW.is_test THEN RETURN NEW; END IF;
  IF NOT EXISTS (SELECT 1 FROM settings_module WHERE organization_id=NEW.organization_id AND module='gym')
    OR NOT EXISTS (SELECT 1 FROM settings_module WHERE organization_id=NEW.organization_id AND module='tasks')
    THEN RETURN NEW;
  END IF;
  SELECT id INTO owner_id FROM member WHERE organization_id=NEW.organization_id
    AND user_id=NEW.creator_user_id AND NOT team_invitation_pending LIMIT 1;
  SELECT name INTO contact_name FROM contact WHERE organization_id=NEW.organization_id AND id=NEW.contact_id;
  IF owner_id IS NULL OR contact_name IS NULL THEN RETURN NEW; END IF;
  INSERT INTO crm_task(organization_id,creator_id,assignee_id,title,description,due_at,links,request_id,request_hash)
    VALUES(NEW.organization_id,owner_id,owner_id,'Retomar aula experimental de '||contact_name,
      'Aula experimental marcada como ausência na Agenda.',now()+interval '1 day',
      jsonb_build_array(jsonb_build_object('kind','contact','id',NEW.contact_id)),gen_random_uuid(),'gym-trial')
    RETURNING id INTO task_id;
  UPDATE gym_trial_booking SET followup_id=task_id WHERE organization_id=NEW.organization_id AND booking_id=NEW.id;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER gym_trial_absence AFTER UPDATE OF status ON booking
  FOR EACH ROW WHEN (NEW.status='no_show' AND NEW.status IS DISTINCT FROM OLD.status)
  EXECUTE FUNCTION gym_trial_absence();
