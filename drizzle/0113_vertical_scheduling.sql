CREATE TABLE vertical_professional (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  module text NOT NULL CHECK(module IN ('barber','clinic')),
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  specialization text NOT NULL DEFAULT '',
  location text NOT NULL DEFAULT '',
  weekdays smallint[] NOT NULL DEFAULT '{1,2,3,4,5,6}',
  opens_at time NOT NULL DEFAULT '09:00',
  closes_at time NOT NULL DEFAULT '18:00',
  active boolean NOT NULL DEFAULT true,
  PRIMARY KEY(organization_id,module,id),
  CHECK(weekdays <@ ARRAY[1,2,3,4,5,6,7]::smallint[] AND cardinality(weekdays)>0),
  CHECK(opens_at<closes_at)
);
--> statement-breakpoint
CREATE UNIQUE INDEX vertical_professional_name ON vertical_professional(organization_id,module,lower(name),lower(location));
--> statement-breakpoint
CREATE TABLE vertical_service (
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  module text NOT NULL CHECK(module IN ('barber','clinic')),
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  duration_minutes smallint NOT NULL CHECK(duration_minutes BETWEEN 5 AND 480),
  price_cents integer NOT NULL CHECK(price_cents>=0),
  active boolean NOT NULL DEFAULT true,
  PRIMARY KEY(organization_id,module,id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX vertical_service_name ON vertical_service(organization_id,module,lower(name));
--> statement-breakpoint
CREATE TABLE vertical_package (
  organization_id text NOT NULL,
  module text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  contact_id text NOT NULL REFERENCES contact(id) ON DELETE CASCADE,
  service_id uuid NOT NULL,
  total smallint NOT NULL CHECK(total BETWEEN 1 AND 500),
  used smallint NOT NULL DEFAULT 0,
  expires_on date,
  status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(organization_id,module,id),
  FOREIGN KEY(organization_id,module,service_id) REFERENCES vertical_service(organization_id,module,id),
  CHECK(used BETWEEN 0 AND total)
);
--> statement-breakpoint
CREATE INDEX vertical_package_contact ON vertical_package(organization_id,module,contact_id,created_at DESC);
--> statement-breakpoint
CREATE TABLE vertical_appointment (
  organization_id text NOT NULL,
  module text NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  professional_id uuid NOT NULL,
  service_id uuid NOT NULL,
  contact_id text NOT NULL REFERENCES contact(id) ON DELETE CASCADE,
  package_id uuid,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  price_cents integer NOT NULL CHECK(price_cents>=0),
  status text NOT NULL DEFAULT 'booked' CHECK(status IN ('booked','confirmed','arrived','done','no_show','cancelled')),
  creator_user_id text REFERENCES "user"(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(organization_id,module,id),
  FOREIGN KEY(organization_id,module,professional_id) REFERENCES vertical_professional(organization_id,module,id),
  FOREIGN KEY(organization_id,module,service_id) REFERENCES vertical_service(organization_id,module,id),
  FOREIGN KEY(organization_id,module,package_id) REFERENCES vertical_package(organization_id,module,id),
  CHECK(starts_at<ends_at)
);
--> statement-breakpoint
CREATE INDEX vertical_appointment_time ON vertical_appointment(organization_id,module,starts_at);
--> statement-breakpoint
CREATE INDEX vertical_appointment_contact ON vertical_appointment(organization_id,module,contact_id,starts_at DESC);
--> statement-breakpoint
CREATE INDEX vertical_appointment_slot ON vertical_appointment(organization_id,module,professional_id,starts_at,ends_at) WHERE status NOT IN ('no_show','cancelled');
