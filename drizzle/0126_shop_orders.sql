CREATE TABLE shop_order_connection (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('nuvemshop','woocommerce','shopify','shopee','mercadolivre','lojaintegrada','yampi')),
  name text NOT NULL,
  account text NOT NULL,
  credentials jsonb NOT NULL,
  last_sync timestamptz,
  sync_started_at timestamptz,
  last_attempt_at timestamptz,
  sync_error text,
  UNIQUE (organization_id, provider, account),
  UNIQUE (organization_id, id)
);
--> statement-breakpoint
CREATE TABLE shop_order (
  organization_id text NOT NULL,
  connection_id uuid NOT NULL,
  external_id text NOT NULL,
  number text NOT NULL,
  contact_id text REFERENCES contact(id) ON DELETE SET NULL,
  placed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  data jsonb NOT NULL,
  PRIMARY KEY (connection_id, external_id),
  FOREIGN KEY (organization_id, connection_id) REFERENCES shop_order_connection(organization_id, id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX shop_order_contact_idx ON shop_order(organization_id, contact_id, placed_at DESC);
--> statement-breakpoint
CREATE INDEX shop_order_number_idx ON shop_order(organization_id, number);
