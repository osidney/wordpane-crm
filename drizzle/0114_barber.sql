CREATE TABLE barber_customer (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  contact_id text NOT NULL REFERENCES contact(id) ON DELETE CASCADE,
  module text GENERATED ALWAYS AS ('barber'::text) STORED,
  preferred_professional_id uuid,
  preferences text NOT NULL DEFAULT '',
  cadence_days smallint NOT NULL DEFAULT 30 CHECK(cadence_days BETWEEN 1 AND 365),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(organization_id,contact_id),
  FOREIGN KEY(organization_id,module,preferred_professional_id) REFERENCES vertical_professional(organization_id,module,id)
);
--> statement-breakpoint
CREATE TABLE barber_commission_rate (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  module text GENERATED ALWAYS AS ('barber'::text) STORED,
  professional_id uuid NOT NULL,
  basis_points smallint NOT NULL CHECK(basis_points BETWEEN 0 AND 10000),
  PRIMARY KEY(organization_id,professional_id),
  FOREIGN KEY(organization_id,module,professional_id) REFERENCES vertical_professional(organization_id,module,id)
);
--> statement-breakpoint
CREATE TABLE barber_commission_entry (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  module text GENERATED ALWAYS AS ('barber'::text) STORED,
  appointment_id uuid NOT NULL,
  professional_id uuid NOT NULL,
  basis_points smallint NOT NULL CHECK(basis_points BETWEEN 0 AND 10000),
  commission_cents integer NOT NULL CHECK(commission_cents >= 0),
  service_day timestamptz NOT NULL,
  PRIMARY KEY(organization_id,appointment_id),
  FOREIGN KEY(organization_id,module,appointment_id) REFERENCES vertical_appointment(organization_id,module,id) ON DELETE CASCADE,
  FOREIGN KEY(organization_id,module,professional_id) REFERENCES vertical_professional(organization_id,module,id)
);
--> statement-breakpoint
CREATE INDEX barber_commission_entry_period ON barber_commission_entry(organization_id,service_day,professional_id);
--> statement-breakpoint
CREATE FUNCTION barber_capture_commission() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE basis smallint;
BEGIN
  SELECT basis_points INTO basis FROM barber_commission_rate
    WHERE organization_id=NEW.organization_id AND professional_id=NEW.professional_id;

  INSERT INTO barber_commission_entry(organization_id,appointment_id,professional_id,basis_points,commission_cents,service_day)
    VALUES(NEW.organization_id,NEW.id,NEW.professional_id,coalesce(basis,0),
      round(NEW.price_cents::numeric * coalesce(basis,0) / 10000)::integer,NEW.starts_at)
    ON CONFLICT(organization_id,appointment_id) DO NOTHING;
  RETURN NEW;
END
$$;
--> statement-breakpoint
CREATE TRIGGER barber_capture_commission AFTER UPDATE OF status ON vertical_appointment
  FOR EACH ROW WHEN (NEW.module='barber' AND NEW.status='done' AND OLD.status<>'done')
  EXECUTE FUNCTION barber_capture_commission();
--> statement-breakpoint
CREATE TABLE barber_followup (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  contact_id text NOT NULL REFERENCES contact(id) ON DELETE CASCADE,
  module text GENERATED ALWAYS AS ('barber'::text) STORED,
  appointment_id uuid NOT NULL,
  task_id uuid NOT NULL REFERENCES crm_task(id) ON DELETE CASCADE,
  PRIMARY KEY(organization_id,contact_id,appointment_id),
  FOREIGN KEY(organization_id,module,appointment_id) REFERENCES vertical_appointment(organization_id,module,id) ON DELETE CASCADE
);
