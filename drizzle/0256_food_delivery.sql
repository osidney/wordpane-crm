ALTER TABLE food_shop
  ADD COLUMN cover text NOT NULL DEFAULT '',
  ADD COLUMN brand text NOT NULL DEFAULT '#008642',
  ADD COLUMN domain text NOT NULL DEFAULT '',
  ADD COLUMN tables_count integer NOT NULL DEFAULT 0 CHECK(tables_count BETWEEN 0 AND 500),
  ADD COLUMN card_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN cashback integer NOT NULL DEFAULT 0 CHECK(cashback BETWEEN 0 AND 30),
  ADD COLUMN loyalty integer NOT NULL DEFAULT 0 CHECK(loyalty BETWEEN 0 AND 100),
  ADD COLUMN recover boolean NOT NULL DEFAULT false,
  ADD COLUMN ai_orders boolean NOT NULL DEFAULT false,
  ADD COLUMN food_tag uuid,
  ADD FOREIGN KEY(organization_id,food_tag) REFERENCES crm_label(organization_id,id);
CREATE INDEX food_domain_idx ON food_shop(lower(domain)) WHERE published AND domain<>'';
ALTER TABLE food_product
  ADD COLUMN featured boolean NOT NULL DEFAULT false,
  ADD COLUMN combo boolean NOT NULL DEFAULT false,
  ADD COLUMN pizza boolean NOT NULL DEFAULT false,
  ADD COLUMN cost integer CHECK(cost BETWEEN 0 AND 10000000);
CREATE TABLE food_coupon (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL, shop_id uuid NOT NULL,
  code text NOT NULL CHECK(code ~ '^[A-Z0-9_-]{3,30}$'),
  kind text NOT NULL CHECK(kind IN ('percent','fixed','delivery')),
  value integer NOT NULL DEFAULT 0 CHECK(value>=0 AND (kind<>'percent' OR value<=100)),
  minimum integer NOT NULL DEFAULT 0 CHECK(minimum>=0),
  expires_at timestamptz, active boolean NOT NULL DEFAULT true,
  UNIQUE(shop_id,code),
  FOREIGN KEY(organization_id,shop_id) REFERENCES food_shop(organization_id,id) ON DELETE CASCADE
);
ALTER TABLE food_cart
  ADD COLUMN mode text NOT NULL DEFAULT 'cart' CHECK(mode IN ('cart','menu','selection')),
  ADD COLUMN selection jsonb NOT NULL DEFAULT '[]',
  ADD COLUMN sender text,
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN opened_at timestamptz,
  ADD COLUMN reminder_failed boolean NOT NULL DEFAULT false,
  ADD COLUMN reminded_at timestamptz;
CREATE INDEX food_cart_usage ON food_cart(organization_id,shop_id,created_at);
ALTER TABLE food_order DROP CONSTRAINT food_order_pay_method_check,
  ADD CONSTRAINT food_order_pay_method_check CHECK(pay_method IN ('pix','onsite','ifood','card')),
  ADD COLUMN table_number integer CHECK(table_number BETWEEN 1 AND 500),
  ADD COLUMN coupon text,
  ADD COLUMN discount integer NOT NULL DEFAULT 0 CHECK(discount>=0),
  ADD COLUMN credit_order uuid,
  ADD COLUMN credit_used integer NOT NULL DEFAULT 0 CHECK(credit_used>=0),
  ADD COLUMN earned integer NOT NULL DEFAULT 0 CHECK(earned>=0),
  ADD COLUMN points integer NOT NULL DEFAULT 0 CHECK(points>=0),
  ADD COLUMN cart_id uuid,
  ADD COLUMN cost bigint,
  ADD COLUMN rating integer CHECK(rating BETWEEN 1 AND 5),
  ADD COLUMN feedback text,
  ADD COLUMN checked_at timestamptz,
  ADD FOREIGN KEY(organization_id,credit_order) REFERENCES food_order(organization_id,id);
CREATE INDEX food_credit_usage ON food_order(shop_id,credit_order) WHERE credit_order IS NOT NULL;
CREATE INDEX food_conversion_idx ON food_order(shop_id,cart_id) WHERE cart_id IS NOT NULL;
CREATE INDEX food_reconcile_idx ON food_order(checked_at) WHERE state='awaiting';

CREATE TABLE food_rider (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL,
  shop_id uuid NOT NULL,
  name text NOT NULL,
  phone text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  UNIQUE (organization_id,shop_id,id),
  FOREIGN KEY (organization_id,shop_id) REFERENCES food_shop(organization_id,id) ON DELETE CASCADE
);
ALTER TABLE food_order ADD COLUMN rider_id uuid,
  ADD CONSTRAINT food_order_rider_fk FOREIGN KEY (organization_id,shop_id,rider_id)
  REFERENCES food_rider (organization_id,shop_id,id);
CREATE INDEX food_order_rider_idx ON food_order(organization_id,shop_id,rider_id,state) WHERE rider_id IS NOT NULL;
