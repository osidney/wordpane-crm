CREATE TABLE petshop_pet (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  contact_id text NOT NULL REFERENCES contact(id) ON DELETE CASCADE,
  name text NOT NULL,
  species text NOT NULL,
  breed text NOT NULL DEFAULT '',
  size text NOT NULL DEFAULT '',
  birthday date,
  care_notes text NOT NULL DEFAULT '',
  archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id),
  UNIQUE (organization_id,id,contact_id)
);
--> statement-breakpoint
CREATE INDEX petshop_pet_tutor ON petshop_pet(organization_id,contact_id);
--> statement-breakpoint
CREATE TABLE petshop_service (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  category text NOT NULL CHECK (category IN ('grooming','daycare','boarding')),
  duration_minutes integer NOT NULL CHECK(duration_minutes BETWEEN 5 AND 43200),
  capacity integer NOT NULL CHECK(capacity BETWEEN 1 AND 300),
  return_days integer CHECK(return_days BETWEEN 1 AND 365),
  price_cents integer NOT NULL CHECK(price_cents >= 0),
  active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (organization_id,id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX petshop_service_name ON petshop_service(organization_id,lower(name));
--> statement-breakpoint
CREATE TABLE petshop_package (
  organization_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  pet_id uuid NOT NULL,
  service_id uuid NOT NULL,
  lead_id text REFERENCES lead(id) ON DELETE SET NULL,
  title text NOT NULL,
  purchased_on date NOT NULL,
  expires_on date,
  price_cents integer NOT NULL CHECK(price_cents >= 0),
  credits integer NOT NULL CHECK(credits BETWEEN 1 AND 200),
  reserved integer NOT NULL DEFAULT 0,
  consumed integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id),
  UNIQUE (organization_id,id,pet_id,service_id),
  FOREIGN KEY (organization_id,pet_id) REFERENCES petshop_pet(organization_id,id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id,service_id) REFERENCES petshop_service(organization_id,id),
  CHECK (reserved >= 0 AND consumed >= 0 AND reserved + consumed <= credits),
  CHECK (expires_on IS NULL OR purchased_on <= expires_on)
);
--> statement-breakpoint
CREATE INDEX petshop_package_pet ON petshop_package(organization_id,pet_id,service_id);
--> statement-breakpoint
CREATE TABLE petshop_booking (
  organization_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  pet_id uuid NOT NULL,
  service_id uuid NOT NULL,
  package_id uuid,
  lead_id text REFERENCES lead(id) ON DELETE SET NULL,
  service_name text NOT NULL,
  category text NOT NULL CHECK (category IN ('grooming','daycare','boarding')),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'booked'
    CHECK(status IN ('booked','received','in_progress','ready','picked_up','cancelled')),
  price_cents integer NOT NULL CHECK(price_cents >= 0),
  return_days integer CHECK(return_days BETWEEN 1 AND 365),
  return_task_id uuid REFERENCES crm_task(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,pet_id) REFERENCES petshop_pet(organization_id,id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id,service_id) REFERENCES petshop_service(organization_id,id),
  FOREIGN KEY (organization_id,package_id,pet_id,service_id) REFERENCES petshop_package(organization_id,id,pet_id,service_id),
  CHECK (ends_at>starts_at)
);
--> statement-breakpoint
CREATE INDEX petshop_booking_schedule ON petshop_booking(organization_id,starts_at,ends_at);
--> statement-breakpoint
CREATE INDEX petshop_booking_service ON petshop_booking(organization_id,service_id,starts_at,ends_at) WHERE status NOT IN ('cancelled','picked_up');
--> statement-breakpoint
CREATE INDEX petshop_booking_pet ON petshop_booking(organization_id,pet_id,starts_at DESC);
--> statement-breakpoint
CREATE TABLE petshop_booking_event (
  organization_id text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL,
  status text NOT NULL CHECK(status IN ('booked','received','in_progress','ready','picked_up','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,booking_id) REFERENCES petshop_booking(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX petshop_booking_event_timeline ON petshop_booking_event(organization_id,booking_id,created_at,id);
--> statement-breakpoint
CREATE TABLE petshop_birthday_reminder (
  organization_id text NOT NULL,
  pet_id uuid NOT NULL,
  day date NOT NULL,
  task_id uuid REFERENCES crm_task(id) ON DELETE SET NULL,
  PRIMARY KEY (organization_id,pet_id,day),
  FOREIGN KEY (organization_id,pet_id) REFERENCES petshop_pet(organization_id,id) ON DELETE CASCADE
);
