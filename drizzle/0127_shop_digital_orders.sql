ALTER TABLE shop_order_connection DROP CONSTRAINT shop_order_connection_provider_check;
--> statement-breakpoint
ALTER TABLE shop_order_connection ADD CONSTRAINT shop_order_connection_provider_check CHECK (provider IN (
  'nuvemshop','woocommerce','shopify','shopee','mercadolivre','lojaintegrada','yampi',
  'hotmart','kiwify','eduzz','monetizze','cakto','perfectpay'
));
--> statement-breakpoint
ALTER TABLE shop_order_connection ADD COLUMN mode text NOT NULL DEFAULT 'store' CHECK (mode IN ('store','digital'));
--> statement-breakpoint
ALTER TABLE shop_order ADD COLUMN digital_subscription_id text, ADD COLUMN digital_link_manual boolean NOT NULL DEFAULT false,
  ADD COLUMN digital_live boolean NOT NULL DEFAULT false;
--> statement-breakpoint
CREATE TABLE shop_digital_event (
  organization_id text NOT NULL,
  connection_id uuid NOT NULL,
  event_key text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (connection_id,event_key),
  FOREIGN KEY (organization_id,connection_id) REFERENCES shop_order_connection(organization_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE shop_digital_subscription (
  organization_id text NOT NULL,
  connection_id uuid NOT NULL,
  external_id text NOT NULL,
  status text NOT NULL,
  renewal_at timestamptz,
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (connection_id,external_id),
  FOREIGN KEY (organization_id,connection_id) REFERENCES shop_order_connection(organization_id,id) ON DELETE CASCADE
);
