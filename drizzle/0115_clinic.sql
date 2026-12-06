CREATE TABLE clinic_patient (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  contact_id text NOT NULL REFERENCES contact(id) ON DELETE CASCADE,
  guardian_contact_id text REFERENCES contact(id) ON DELETE SET NULL,
  payment_mode text NOT NULL DEFAULT 'unspecified' CHECK (payment_mode IN ('unspecified','private','insurance','other')),
  preferred_unit text NOT NULL DEFAULT '',
  return_on date,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,contact_id),
  CHECK (guardian_contact_id IS DISTINCT FROM contact_id)
);
--> statement-breakpoint
CREATE TABLE clinic_waitlist (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  module text GENERATED ALWAYS AS ('clinic'::text) STORED,
  contact_id text NOT NULL REFERENCES contact(id) ON DELETE CASCADE,
  service_id uuid NOT NULL,
  professional_id uuid,
  from_on date NOT NULL,
  through_on date,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','placed','closed')),
  appointment_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,module,service_id) REFERENCES vertical_service(organization_id,module,id),
  FOREIGN KEY (organization_id,module,professional_id) REFERENCES vertical_professional(organization_id,module,id),
  FOREIGN KEY (organization_id,module,appointment_id) REFERENCES vertical_appointment(organization_id,module,id),
  CHECK (through_on IS NULL OR through_on >= from_on),
  CHECK ((status = 'placed') = (appointment_id IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX clinic_waitlist_open ON clinic_waitlist(organization_id,contact_id,service_id) WHERE status='waiting';
--> statement-breakpoint
CREATE INDEX clinic_waitlist_order ON clinic_waitlist(organization_id,created_at) WHERE status='waiting';
