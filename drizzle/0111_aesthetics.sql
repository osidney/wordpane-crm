CREATE TABLE aesthetics_professional (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  name text NOT NULL,
  specialty text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  UNIQUE (organization_id, id)
);
--> statement-breakpoint
CREATE TABLE aesthetics_procedure (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  name text NOT NULL,
  duration_minutes smallint NOT NULL CHECK (duration_minutes BETWEEN 10 AND 240),
  price_cents integer NOT NULL CHECK (price_cents >= 0),
  room text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  UNIQUE (organization_id, id)
);
--> statement-breakpoint
CREATE TABLE aesthetics_offer (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  procedure_id uuid NOT NULL,
  name text NOT NULL,
  sessions smallint NOT NULL CHECK (sessions BETWEEN 1 AND 100),
  price_cents integer NOT NULL CHECK (price_cents >= 0),
  validity_days smallint NOT NULL CHECK (validity_days BETWEEN 1 AND 730),
  active boolean NOT NULL DEFAULT true,
  UNIQUE (organization_id, id),
  FOREIGN KEY (organization_id, procedure_id) REFERENCES aesthetics_procedure(organization_id, id)
);
--> statement-breakpoint
CREATE TABLE aesthetics_package (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  contact_id text NOT NULL REFERENCES contact(id) ON DELETE CASCADE,
  offer_id uuid NOT NULL,
  procedure_id uuid NOT NULL,
  lead_id text REFERENCES lead(id) ON DELETE SET NULL,
  name text NOT NULL,
  procedure_name text NOT NULL,
  sessions smallint NOT NULL CHECK (sessions BETWEEN 1 AND 100),
  used_sessions smallint NOT NULL DEFAULT 0 CHECK (used_sessions >= 0 AND used_sessions <= sessions),
  price_cents integer NOT NULL CHECK (price_cents >= 0),
  starts_on date NOT NULL,
  expires_on date NOT NULL CHECK (expires_on >= starts_on),
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  request_id uuid NOT NULL,
  UNIQUE (organization_id, id),
  UNIQUE (organization_id, id, contact_id, procedure_id),
  UNIQUE (organization_id, request_id),
  FOREIGN KEY (organization_id, offer_id) REFERENCES aesthetics_offer(organization_id, id),
  FOREIGN KEY (organization_id, procedure_id) REFERENCES aesthetics_procedure(organization_id, id)
);
--> statement-breakpoint
CREATE INDEX aesthetics_package_contact_idx ON aesthetics_package (organization_id, contact_id, expires_on);
--> statement-breakpoint
CREATE TABLE aesthetics_appointment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  contact_id text NOT NULL REFERENCES contact(id) ON DELETE CASCADE,
  procedure_id uuid NOT NULL,
  professional_id uuid NOT NULL,
  package_id uuid,
  booking_id text NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind IN ('evaluation', 'session')),
  procedure_name text NOT NULL,
  professional_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  consumed boolean NOT NULL DEFAULT false,
  request_id uuid NOT NULL,
  UNIQUE (organization_id, request_id),
  FOREIGN KEY (organization_id, procedure_id) REFERENCES aesthetics_procedure(organization_id, id),
  FOREIGN KEY (organization_id, professional_id) REFERENCES aesthetics_professional(organization_id, id),
  FOREIGN KEY (organization_id, package_id, contact_id, procedure_id)
    REFERENCES aesthetics_package(organization_id, id, contact_id, procedure_id),
  CHECK (kind = 'session' OR package_id IS NULL),
  CHECK (NOT consumed OR package_id IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX aesthetics_appointment_package_idx ON aesthetics_appointment (organization_id, package_id);
--> statement-breakpoint
CREATE INDEX aesthetics_appointment_contact_idx ON aesthetics_appointment (organization_id, contact_id, created_at);
--> statement-breakpoint
CREATE FUNCTION aesthetics_booking_credit() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  entry aesthetics_appointment%ROWTYPE;
  completed boolean;
BEGIN
  SELECT * INTO entry FROM aesthetics_appointment
    WHERE organization_id = OLD.organization_id AND booking_id = OLD.id
    FOR UPDATE;
  IF NOT FOUND THEN RETURN NULL; END IF;

  IF entry.package_id IS NULL THEN
    IF TG_OP = 'DELETE' THEN DELETE FROM aesthetics_appointment WHERE id = entry.id; END IF;
    RETURN NULL;
  END IF;

  completed := CASE WHEN TG_OP = 'UPDATE' THEN NEW.status = 'realizada' ELSE false END;
  IF completed AND NOT entry.consumed THEN
    UPDATE aesthetics_package SET used_sessions = used_sessions + 1
      WHERE organization_id = entry.organization_id AND id = entry.package_id
        AND cancelled_at IS NULL AND used_sessions < sessions;
    IF NOT FOUND THEN
      RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'aesthetics_package_credit_unavailable';
    END IF;
  ELSIF entry.consumed AND NOT completed THEN
    UPDATE aesthetics_package SET used_sessions = used_sessions - 1
      WHERE organization_id = entry.organization_id AND id = entry.package_id;
  END IF;
  IF completed IS DISTINCT FROM entry.consumed THEN
    UPDATE aesthetics_appointment SET consumed = completed WHERE id = entry.id;
  END IF;
  IF TG_OP = 'DELETE' THEN
    DELETE FROM aesthetics_appointment WHERE id = entry.id;
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER aesthetics_booking_credit_trigger
  AFTER UPDATE OF status OR DELETE ON booking
  FOR EACH ROW EXECUTE FUNCTION aesthetics_booking_credit();
