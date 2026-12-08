ALTER TABLE shop_order_connection DROP CONSTRAINT shop_order_connection_provider_check;
--> statement-breakpoint
ALTER TABLE shop_order_connection ADD CONSTRAINT shop_order_connection_provider_check CHECK (provider IN (
  'nuvemshop','woocommerce','shopify','shopee','mercadolivre','lojaintegrada','yampi',
  'hotmart','kiwify','eduzz','monetizze','cakto','perfectpay','greenn'
));
