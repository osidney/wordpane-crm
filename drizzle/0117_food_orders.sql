CREATE TABLE food_shop (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  logo text NOT NULL DEFAULT '',
  pickup_address text NOT NULL DEFAULT '',
  timezone text NOT NULL DEFAULT 'America/Sao_Paulo',
  phone text NOT NULL DEFAULT '',
  published boolean NOT NULL DEFAULT false,
  paused boolean NOT NULL DEFAULT false,
  pickup boolean NOT NULL DEFAULT true,
  pay_at_store boolean NOT NULL DEFAULT true,
  pix_environment text CHECK (pix_environment IN ('sandbox','production')),
  prep_minutes integer NOT NULL DEFAULT 30 CHECK (prep_minutes BETWEEN 5 AND 1440),
  capacity integer NOT NULL DEFAULT 15 CHECK (capacity BETWEEN 1 AND 1000),
  opens_at time NOT NULL DEFAULT '00:00',
  closes_at time NOT NULL DEFAULT '23:59',
  weekdays smallint[] NOT NULL DEFAULT '{1,2,3,4,5,6,7}',
  scheduled boolean NOT NULL DEFAULT true,
  notify_whatsapp boolean NOT NULL DEFAULT false,
  ifood_merchant uuid UNIQUE,
  ifood_credentials jsonb,
  ifood_synced_at timestamptz,
  ifood_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(organization_id,id),
  CHECK(opens_at<closes_at)
);
CREATE TABLE food_product (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL,
  shop_id uuid NOT NULL,
  name text NOT NULL,
  category text NOT NULL,
  description text NOT NULL DEFAULT '',
  photo text NOT NULL DEFAULT '',
  price integer NOT NULL CHECK (price BETWEEN 1 AND 10000000),
  recipe jsonb NOT NULL DEFAULT '{"sizes":[],"groups":[]}',
  available boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id,shop_id) REFERENCES food_shop(organization_id,id) ON DELETE CASCADE
);
CREATE INDEX food_product_shop_idx ON food_product(shop_id,available,category);
CREATE TABLE food_zone (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL,
  shop_id uuid NOT NULL,
  name text NOT NULL,
  cep_from integer NOT NULL CHECK(cep_from BETWEEN 0 AND 99999999),
  cep_through integer NOT NULL CHECK(cep_through BETWEEN cep_from AND 99999999),
  fee integer NOT NULL CHECK(fee BETWEEN 0 AND 10000000),
  delivery_minutes integer NOT NULL DEFAULT 15 CHECK(delivery_minutes BETWEEN 0 AND 720),
  active boolean NOT NULL DEFAULT true,
  FOREIGN KEY (organization_id,shop_id) REFERENCES food_shop(organization_id,id) ON DELETE CASCADE
);
CREATE TABLE food_order (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL,
  shop_id uuid NOT NULL,
  number bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  external_id uuid UNIQUE,
  request_id uuid NOT NULL,
  request_fingerprint text NOT NULL DEFAULT '',
  source text NOT NULL CHECK(source IN ('web','whatsapp','ifood')),
  buyer_name text NOT NULL,
  buyer_phone text NOT NULL DEFAULT '',
  contact_id text REFERENCES contact(id) ON DELETE SET NULL,
  conversation_id text REFERENCES conversation(id) ON DELETE SET NULL,
  address text NOT NULL DEFAULT '',
  fulfillment text NOT NULL CHECK(fulfillment IN ('pickup','delivery','table')),
  delivery_owner text NOT NULL DEFAULT 'store' CHECK(delivery_owner IN ('store','ifood')),
  pay_method text NOT NULL CHECK(pay_method IN ('pix','onsite','ifood')),
  payment_state text NOT NULL CHECK(payment_state IN ('pending','paid','onsite','failed','refunded','review')),
  state text NOT NULL CHECK(state IN ('awaiting','new','preparing','ready','dispatched','completed','cancelled')),
  lines jsonb NOT NULL,
  subtotal integer NOT NULL CHECK(subtotal>=0),
  delivery_fee integer NOT NULL CHECK(delivery_fee>=0),
  total integer NOT NULL CHECK(total>=0),
  scheduled_at timestamptz,
  estimate_at timestamptz NOT NULL,
  notes text NOT NULL DEFAULT '',
  was_pix_requested boolean NOT NULL DEFAULT false,
  pix_environment text CHECK (pix_environment IN ('sandbox','production')),
  pix_payer jsonb,
  provider_payment text,
  payment_url text,
  remote_changed_at timestamptz,
  remote_command text,
  remote_command_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE(shop_id,request_id),
  UNIQUE(organization_id,id),
  FOREIGN KEY (organization_id,shop_id) REFERENCES food_shop(organization_id,id) ON DELETE CASCADE
);
CREATE INDEX food_order_queue_idx ON food_order(shop_id,state,scheduled_at,created_at DESC);
CREATE INDEX food_order_contact_idx ON food_order(organization_id,contact_id,created_at DESC) WHERE contact_id IS NOT NULL;
CREATE UNIQUE INDEX food_order_provider_idx ON food_order(organization_id,pix_environment,provider_payment) WHERE provider_payment IS NOT NULL;
CREATE TABLE food_event (
  organization_id text NOT NULL,
  order_id uuid NOT NULL,
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  state text NOT NULL,
  actor text NOT NULL,
  notice_state text NOT NULL DEFAULT 'waiting' CHECK(notice_state IN ('waiting','sending','sent','skipped','failed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id,order_id) REFERENCES food_order(organization_id,id) ON DELETE CASCADE
);
CREATE TABLE food_ifood_event (
  organization_id text NOT NULL,
  shop_id uuid NOT NULL,
  event_id text NOT NULL,
  PRIMARY KEY(shop_id,event_id),
  FOREIGN KEY (organization_id,shop_id) REFERENCES food_shop(organization_id,id) ON DELETE CASCADE
);
CREATE TABLE food_cart (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL,
  shop_id uuid NOT NULL,
  conversation_id text NOT NULL REFERENCES conversation(id) ON DELETE CASCADE,
  items jsonb NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '24 hours',
  FOREIGN KEY (organization_id,shop_id) REFERENCES food_shop(organization_id,id) ON DELETE CASCADE
);

CREATE TABLE food_ifood_dispute (
  organization_id text NOT NULL,
  order_id uuid NOT NULL,
  dispute_id uuid NOT NULL,
  message text NOT NULL,
  reasons text[] NOT NULL DEFAULT '{}',
  deadline timestamptz,
  resolution text,
  PRIMARY KEY(order_id,dispute_id),
  FOREIGN KEY (organization_id,order_id) REFERENCES food_order(organization_id,id) ON DELETE CASCADE
);
