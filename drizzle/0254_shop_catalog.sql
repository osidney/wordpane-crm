CREATE TABLE "shop_catalog_config" (
	"organization_id" text NOT NULL,
	"connection_id" uuid NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"ai_enabled" boolean DEFAULT false NOT NULL,
	"credentials_cipher" text,
	"credentials_iv" text,
	"credentials_tag" text,
	"last_sync" timestamp (3) with time zone,
	"last_attempt_at" timestamp (3) with time zone,
	"sync_started_at" timestamp (3) with time zone,
	"sync_error" text,
	"item_count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "shop_catalog_config_organization_id_connection_id_pk" PRIMARY KEY("organization_id","connection_id"),
	CONSTRAINT "shop_catalog_ai_requires_enabled" CHECK (not "shop_catalog_config"."ai_enabled" or "shop_catalog_config"."enabled"),
	CONSTRAINT "shop_catalog_complete_credentials" CHECK (num_nonnulls("shop_catalog_config"."credentials_cipher", "shop_catalog_config"."credentials_iv", "shop_catalog_config"."credentials_tag") in (0,3))
);
--> statement-breakpoint
CREATE TABLE "shop_catalog_item" (
	"organization_id" text NOT NULL,
	"connection_id" uuid NOT NULL,
	"id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"external_id" text NOT NULL,
	"data" jsonb NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "shop_catalog_item_organization_id_id_pk" PRIMARY KEY("organization_id","id"),
	CONSTRAINT "shop_catalog_external_id" UNIQUE("organization_id","connection_id","external_id")
);
--> statement-breakpoint
ALTER TABLE "shop_catalog_config" ADD CONSTRAINT "shop_catalog_connection_fk" FOREIGN KEY ("organization_id","connection_id") REFERENCES "shop_order_connection"("organization_id","id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "shop_catalog_item" ADD CONSTRAINT "shop_catalog_config_fk" FOREIGN KEY ("organization_id","connection_id") REFERENCES "shop_catalog_config"("organization_id","connection_id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE VIEW "shop_catalog_visible" AS (
  select i.organization_id, i.connection_id, i.id, i.external_id, i.data,
         s.last_sync as synced_at, c.name, c.provider, c.mode = 'digital' as digital,
         s.ai_enabled, (i.data->>'available')::boolean as available
    from shop_catalog_item i
    join shop_catalog_config s using (organization_id, connection_id)
    join shop_order_connection c on c.organization_id = i.organization_id and c.id = i.connection_id
    join settings_module m on m.organization_id = i.organization_id and m.module = 'shop_orders'
   where i.active and s.enabled and s.last_sync > now() - interval '1 hour'
     and ((c.mode = 'store' and c.provider in ('woocommerce','nuvemshop','shopify','mercadolivre'))
       or (c.mode = 'digital' and c.provider = 'hotmart' and s.credentials_cipher is not null))
);
--> statement-breakpoint
-- A store credential change invalidates the old snapshot and its in-flight worker.
-- A digital webhook rotation is independent of the producer's API credentials.
CREATE FUNCTION shop_catalog_reset_store() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE shop_catalog_config
     SET last_sync=NULL, sync_started_at=NULL, last_attempt_at=NULL, sync_error=NULL, item_count=0
   WHERE organization_id=NEW.organization_id AND connection_id=NEW.id AND enabled;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER shop_catalog_reset_store AFTER UPDATE OF credentials ON shop_order_connection
FOR EACH ROW WHEN (NEW.mode='store' AND NEW.credentials IS DISTINCT FROM OLD.credentials)
EXECUTE FUNCTION shop_catalog_reset_store();
