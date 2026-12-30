export const shopProviders = {
  nuvemshop: { name: "Nuvemshop", account: "ID da loja", token: "Token de acesso" },
  woocommerce: { name: "WooCommerce", account: "URL HTTPS da loja", token: "Consumer key", secret: "Consumer secret" },
  shopify: { name: "Shopify", account: "Domínio myshopify.com", token: "Token da Admin API" },
  shopee: { name: "Shopee", account: "ID da loja", token: "Token de acesso", secret: "Partner key", partner: "Partner ID" },
  mercadolivre: { name: "Mercado Livre", account: "ID do vendedor", token: "Token de acesso" },
  lojaintegrada: { name: "Loja Integrada", account: "Identificação da loja", token: "Personal Token" },
  yampi: { name: "Yampi", account: "Alias da loja", token: "User-Token", secret: "User-Secret-Key" },
} satisfies Record<string,{name:string;account:string;token:string;secret?:string;partner?:string}>;

export type ShopProvider = keyof typeof shopProviders;

export const digitalShopProviders = {
  hotmart: {name:"Hotmart", secret:"Hottok", location:"Ferramentas → Webhook"},
  kiwify: {name:"Kiwify", secret:"Token do webhook", location:"Apps → Webhooks"},
  eduzz: {name:"Eduzz", secret:"Chave de assinatura", location:"DevHub → Webhooks"},
  monetizze: {name:"Monetizze", secret:"Chave única do postback", location:"Ferramentas → Postback / Webhook"},
  cakto: {name:"Cakto", secret:"Chave secreta do webhook", location:"Integrações → Webhooks"},
  greenn: {name:"Greenn", secret:"Webhook Token", location:"Produtos → Meus Produtos → Entrega e integrações"},
  perfectpay: {name:"Perfect Pay", secret:"Token do postback", location:"Integrações → Webhooks"},
} as const;
export type DigitalShopProvider = keyof typeof digitalShopProviders;
export const allShopProviders = {...shopProviders,...digitalShopProviders};

/** Confirmed events, in reporting order. Null time means the shop did not date the step. */
export type ShopDeliveryEvent = {
  step: "invoiced" | "preparing" | "shipped" | "received" | "transit" | "out_for_delivery" | "delivered"
    | "attempted" | "exception" | "returned" | "cancelled" | "pickup" | "partial";
  at: string | null;
  code?: string | null;
};

export type ShopOrder = {
  externalId: string;
  number: string;
  placedAt: string | null;
  updatedAt: string | null;
  phone: string | null;
  status: string | null;
  payment: string | null;
  shipping: string | null;
  amount: number | null;
  currency: string | null;
  items: {name: string; quantity: number; productId?:string; catalogId?:string; itemId?:string}[];
  deliveryEvents?: ShopDeliveryEvent[];
  tracking: {code: string | null; url: string | null}[];
  url: string | null;
};

export type ShopOrderCard = Omit<ShopOrder, "phone" | "updatedAt"> & {
  connectionId: string;
  store: string;
  platform: string;
  syncedAt: string | null;
  digital?: boolean;
  subscription?: string | null;
  renewalAt?: string | null;
  access?: string | null;
  accessUrl?: string | null;
};

export type ShopOrderQuery = {
  query: string;
  kind: "all" | "store" | "digital";
  connection?: string;
  page: number;
};

export type ShopOrderRef = Pick<ShopOrderCard, "number" | "connectionId" | "externalId">;
export type ShopOrderSummary = {
  count: number;
  active: (ShopOrderRef & { label: string; placedAt: string | null }) | null;
};

export type ContactShopOrders = {
  orders: ShopOrderCard[];
  hasMore: boolean;
  connections: { id: string; name: string; platform: string }[];
  shops: { id: string; name: string }[];
};
