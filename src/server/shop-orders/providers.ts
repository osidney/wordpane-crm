import { createHmac } from "node:crypto";
import type { ShopOrder, ShopProvider } from "@/lib/shop-orders";
import { shopJson, ShopSyncError } from "./http";
import { deliveryFromOrder, nuvemFulfillments, type DeliveryUpdate } from "./delivery";
import { setTimeout as delay } from "node:timers/promises";

export type Credentials = {token: string; secret?: string; partner?: string};
export type ShopSource = {catalogEnabled?:boolean;provider: ShopProvider; account: string; credentials: Credentials};
type Json = Record<string, unknown>;

const obj = (v: unknown): Json => v && typeof v === "object" && !Array.isArray(v) ? v as Json : {};
const rows = (v: unknown): Json[] => Array.isArray(v) ? v.map(obj) : [];
const str = (v: unknown) => typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, 1000) || null : null;

function timestamp(value: unknown) {
  if (!value || (typeof value !== "number" && typeof value !== "string")) return null;
  const date = new Date(typeof value === "number" ? value * 1000 : value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function url(value: unknown) {
  const text = str(value);
  try {
    const parsed = text && new URL(text);
    return parsed && parsed.protocol === "https:" && !parsed.username && !parsed.password ? parsed.href : null;
  } catch { return null; }
}

export function normalizeShopPhone(value: unknown) {
  const phone = str(value);
  if (!phone || !/^\+?[\d ()-]+$/.test(phone)) return null;
  const digits = phone.replace(/\D/g, "");
  if (!phone.startsWith("+") && /^[1-9]\d{9,10}$/.test(digits)) return "55" + digits;
  return /^[1-9]\d{11,14}$/.test(digits) ? digits : null;
}

export function shopAccount(provider: ShopProvider, input: string) {
  const value = input.trim().toLowerCase();
  if (provider === "woocommerce") {
    try {
      const parsed = new URL(value);
      if (parsed.protocol === "https:" && !parsed.username && !parsed.password && !parsed.port &&
          !parsed.search && !parsed.hash && /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(parsed.hostname) &&
          !/^\d+(\.\d+){3}$/.test(parsed.hostname) && /^\/[a-z0-9/_-]*$/.test(parsed.pathname)) return parsed.href.replace(/\/+$/, "");
    } catch { /* report invalid account below */ }
  } else if (provider === "shopify" ? /^[\w-]+\.myshopify\.com$/.test(value)
    : ["nuvemshop", "mercadolivre", "shopee"].includes(provider) ? /^\d{1,20}$/.test(value)
    : /^[a-z0-9_-]{1,100}$/.test(value)) return value;
  throw new ShopSyncError("Confira a identificação da loja.");
}

const labels: Record<string,string> = {
  pending:"Pendente", unpaid:"Aguardando pagamento", paid:"Pago", processing:"Em processamento", cancelled:"Cancelado",
  canceled:"Cancelado", refunded:"Reembolsado", completed:"Concluído", delivered:"Entregue", shipped:"Enviado",
  ready_to_ship:"Pronto para envio", fulfilled:"Enviado", unfulfilled:"Não enviado", open:"Em aberto", closed:"Encerrado",
  not_fulfilled:"Não enviado", unshipped:"Não enviado", in_cancel:"Cancelamento em análise", failed:"Falhou",
  "on-hold":"Em espera", partially_refunded:"Parcialmente reembolsado", partially_fulfilled:"Envio parcial",
  unpacked:"Aguardando preparação", packed:"Pronto para envio", in_preparation:"Em preparação",
};

function label(value: unknown) {
  const text = str(value);
  return text ? (Object.hasOwn(labels,text.toLowerCase()) ? labels[text.toLowerCase()]! : text) : null;
}

function catalogIdentity(provider:ShopProvider, line: Json){
  const productId = provider==="mercadolivre" ? str(obj(line.item).id) :
    provider==="shopify" ? str(obj(line.product).id)?.split("/").at(-1) :
    provider==="woocommerce"||provider==="nuvemshop" ? str(line.product_id) : null;
  if(!productId||productId==="0")return {};
  const variation = provider==="mercadolivre"?str(obj(line.item).variation_id):
    provider==="shopify"?str(obj(line.variant).id)?.split("/").at(-1):str(line.variation_id??line.variant_id);
  return {productId,...(variation&&variation!=="0"?{catalogId:productId+":"+variation}:{})};
}

export function normalizeShopOrder(provider: ShopProvider, r: Json, store: string): ShopOrder | null {
  const billing = obj(r.billing), customer = obj(r.customer), shipment = obj(r.shipment);
  const shipping = obj(r.shipping), shippingAddress = obj(r.shippingAddress);
  const id = str(provider === "shopee" ? r.order_sn : provider === "lojaintegrada" ? r.numero : r.id);
  if (!id || id.length > 160) return null;
  const itemRows = rows(r.line_items ?? r.itens ?? r.products ?? r.item_list ?? r.order_items ?? obj(r.items).data ?? r.items ?? obj(r.lineItems).nodes);
  const money = obj(obj(r.totalPriceSet).shopMoney);
  const total = str(money.amount ?? r.total_amount ?? r.amount_total ?? r.total ?? r.valor_total);
  const tracking = [
    ...rows(r.fulfillments).flatMap(f => rows(f.trackingInfo)),
    ...rows(r.shipping_lines).flatMap(line => rows(line.tracking)),
    ...rows(r.package_list),
    ...rows(r.envios).map<Json>(item=>({tracking_number:item.objeto})),
    ...rows(r.shipment_tracking),
    ...rows(r.meta_data).filter(m=>m.key==="_wc_shipment_tracking_items").flatMap(m=>rows(m.value)),
    { tracking_number: r.shipping_tracking_number ?? r.codigo_rastreamento ?? shipment.tracking_number ?? r.tracking_number,
      tracking_url: r.shipping_tracking_url ?? r.url_rastreamento ?? shipment.tracking_url ?? r.tracking_url },
  ].map(t => {
    const href = t.url ?? t.tracking_url ?? t.tracking_link ?? t.custom_tracking_link;
    return {code: str(t.number ?? t.tracking_number ?? t.tracking_code), url: typeof href === "string" ? href : null};
  })
    .filter(t => t.code || t.url);
  const finance = str(r.displayFinancialStatus ?? r.payment_status ?? r.situacao_pagamento);
  const status = obj(r.situacao).nome ?? obj(r.status).name ?? obj(obj(r.status).data).name ?? r.order_status ?? str(r.status) ??
    (r.cancelledAt ? "cancelled" : r.closedAt ? "closed" : "open");
  const statusLabel=label(r.cancelledAt ? "cancelled" : status);
  // FULFILLED includes digital goods and pickups. Only a fulfillment event confirms a shipment.
  const shippingLabel=provider==="shopify" && r.displayFulfillmentStatus==="FULFILLED" ? null : label(r.displayFulfillmentStatus ?? r.shipping_status ?? shipment.status ?? shipping.status ?? rows(r.package_list)[0]?.logistics_status);
  const affiliationPhone = provider === "shopee" || provider === "mercadolivre" ? null
    : r.contact_phone ?? r.phone ?? billing.phone ?? customer.phone ?? obj(customer.telefone).numero ??
      shippingAddress.phone ?? obj(r.billingAddress).phone ?? (obj(r.cliente).telefone_celular ?? obj(r.cliente).telefone_principal) ?? obj(customer.data).phone;
  const href = provider === "woocommerce" ? store + "/wp-admin/admin.php?page=wc-orders&action=edit&id=" + encodeURIComponent(id)
    : provider === "shopify" ? "https://" + store + "/admin/orders/" + encodeURIComponent(id.split("/").at(-1)!)
    : provider === "shopee" ? "https://seller.shopee.com.br/portal/sale/order/" + encodeURIComponent(id)
    : provider === "mercadolivre" ? "https://www.mercadolivre.com.br/vendas/" + encodeURIComponent(id) + "/detalhe"
    : url(r.order_status_url ?? r.url ?? r.statusPageUrl);
  return {
    externalId: id, number: str(r.number ?? r.name ?? r.numero ?? r.order_sn) ?? id,
    placedAt: timestamp(r.createdAt ?? r.created_at ?? (str(r.date_created_gmt) && str(r.date_created_gmt)+"Z") ?? r.date_created ?? r.create_time ?? r.data_criacao),
    updatedAt: timestamp(r.updatedAt ?? r.updated_at ?? (str(r.date_modified_gmt) && str(r.date_modified_gmt)+"Z") ?? r.date_last_updated ?? r.update_time ?? r.data_modificacao),
    phone: normalizeShopPhone(affiliationPhone),
    status: statusLabel, payment: label(finance ?? (r.date_paid || r.date_paid_gmt || r.paid_at || obj(r.situacao).aprovado === true || (provider === "mercadolivre" && r.status === "paid") ? "paid" : null)),
    amount: total !== null && Number.isFinite(Number(total)) ? Number(total) : null,
    currency: str(money.currencyCode ?? r.currency ?? r.currency_id) ?? "BRL",
    items: itemRows.slice(0,100).map(item => ({
      ...catalogIdentity(provider,item),
      name: str(item.title ?? item.name ?? item.nome ?? item.item_name ?? obj(item.item).title ?? obj(item.product).name) ?? "Item",
      quantity: Number(item.quantity ?? item.quantidade ?? item.model_quantity_purchased ?? 1) || 1,
    })),
    ...deliveryFromOrder(provider,r,tracking,shippingLabel,statusLabel),
    url: url(href),
  };
}

const orderQuery = `query Orders($cursor: String, $filter: String!) {
  orders(first: 10, after: $cursor, sortKey: UPDATED_AT, reverse: true, query: $filter) {
    pageInfo { hasNextPage endCursor }
    nodes { id name createdAt updatedAt cancelledAt closedAt phone
      displayFinancialStatus displayFulfillmentStatus shippingAddress { phone }
      totalPriceSet { shopMoney { amount currencyCode } }
      lineItems(first: 25) { nodes { title quantity } }
      fulfillments(first: 5) { trackingInfo(first: 5) { number url } }
    }
  }
}`;

// https://tiendanube.github.io/api-documentation/v1/resources/fulfillment-order
// This resource can change independently of the order. A lookup failure must
// never discard the merchant's orders or a previously saved tracking history.
async function nuvemParcels(source: ShopSource, orderId: string) {
  if (source.provider !== "nuvemshop" || !/^\d{1,20}$/.test(orderId) || !/^\d{1,20}$/.test(source.account)) return null;
  const endpoint = new URL("https://api.nuvemshop.com.br/v1/" + source.account + "/orders/" + orderId + "/fulfillment-orders");
  try {
    const data = await shopJson(endpoint, {Authorization:"Bearer " + source.credentials.token,
      "User-Agent":"WordPane CRM (integracoes@wordpane.com)", "Content-Type":"application/json"});
    const result = nuvemFulfillments.safeParse(data);
    return result.success ? result.data : null;
  } catch { return null; }
}

export async function pullNuvemDelivery(source:ShopSource, orderId:string):Promise<DeliveryUpdate|null> {
  const fulfillments = await nuvemParcels(source,orderId);
  return fulfillments ? deliveryFromOrder("nuvemshop",{fulfillments},[],null,null) : null;
}

function needsNuvemDetail(item:Json) {
  if (["cancelled","canceled"].includes(String(item.status))) return false;
  const parcels=rows(item.fulfillments);
  if (parcels.length) return parcels.some(p => obj(p.shipping).type !== "non-shippable" &&
    !rows(p.tracking_events).length && !["IN_PREPARATION","UNPACKED","PACKED"].includes(String(p.status)));
  return !!(item.shipping_tracking_number || item.shipping_tracking_url || item.shipped_at || item.shipping_status==="fulfilled");
}

export async function* pullShopOrders(source: ShopSource, since: Date): AsyncGenerator<ShopOrder[]> {
  const {provider, account, credentials:{token,secret,partner}} = source;
  const bearer = {Authorization: "Bearer " + token};
  const stamp = since.toISOString();
  let cursor: string | null = null;
  let nuvemDetails=5, useAggregates=true, shopifyEvents=true;
  for (let page = 1; page <= 20; page++) {
    let items: Json[];
    let more: boolean;
    if (provider === "shopify") {
      const basic=source.catalogEnabled ? orderQuery.replace("title quantity","title quantity product { id } variant { id }") : orderQuery;
      const query = async (detail:boolean) => {
        const full=detail?basic.replace("trackingInfo(first: 5)",
          "displayStatus deliveredAt inTransitAt events(last: 8) { nodes { status happenedAt } } trackingInfo(first: 5)") : basic;
        const doc=obj(await shopJson(new URL("https://" + account + "/admin/api/2026-07/graphql.json"),
          {"X-Shopify-Access-Token":token,"Content-Type":"application/json"}, "POST",
          JSON.stringify({query:full,variables:{cursor,filter:"updated_at:>=" + stamp}})));
        return obj(obj(doc.data).orders);
      };
      let orderConn = await query(shopifyEvents).catch((error) => {
        if(shopifyEvents && error instanceof ShopSyncError && /HTTP (400|403)\b/.test(error.message))return {} as Json;
        throw error;
      });
      if (!Array.isArray(orderConn.nodes) && shopifyEvents) {
        shopifyEvents=false;
        orderConn=await query(false);
      }
      if (!Array.isArray(orderConn.nodes)) throw new ShopSyncError("Confira o escopo de pedidos da Shopify.");
      items = rows(orderConn.nodes);
      cursor = str(obj(orderConn.pageInfo).endCursor);
      more = !!cursor && obj(orderConn.pageInfo).hasNextPage === true;
    } else if (provider === "shopee") {
      const call = async (path: string, params: Record<string,string>) => {
        const ts = String(Math.floor(Date.now()/1000));
        const sign = createHmac("sha256", secret!).update(partner + path + ts + token + account).digest("hex");
        const address = new URL("https://openplatform.shopee.com.br" + path);
        address.search = new URLSearchParams({...params, timestamp:ts, partner_id:partner!, shop_id:account, access_token:token, sign}).toString();
        const result = obj(await shopJson(address, {}));
        if (result.error) throw new ShopSyncError("A Shopee recusou a consulta. Confira a autorização da loja.");
        return obj(result.response);
      };
      const list = await call("/api/v2/order/get_order_list", {time_range_field:"update_time",time_from:String(Math.floor(since.getTime()/1000)),
        time_to:String(Math.floor(Date.now()/1000)),page_size:"50",cursor:cursor ?? "",response_optional_fields:"order_status"});
      const ids = rows(list.order_list).map(r => str(r.order_sn)).filter(Boolean);
      items = ids.length ? rows((await call("/api/v2/order/get_order_detail",{order_sn_list:ids.join(","),
        response_optional_fields:"total_amount,item_list,package_list,shipping_carrier"})).order_list) : [];
      for (const item of items) {
        if (!["SHIPPED","COMPLETED"].includes(String(item.order_status))) continue;
        const order = str(item.order_sn);
        if (!order) continue;
        const packages = rows(item.package_list).slice(0,10);
        if (!packages.length) packages.push({});
        item.package_list = await Promise.all(packages.map(async pkg => {
          const pkgNumber = str(pkg.package_number);
          try {
            const info = await call("/api/v2/logistics/get_tracking_number", {
              order_sn:order, ...(pkgNumber ? {package_number:pkgNumber} : {}),
            });
            return {...pkg,...info};
          } catch { return pkg; }
        }));
      }
      cursor = str(list.next_cursor);
      more = list.more === true && !!cursor;
    } else {
      const endpoints = {
        woocommerce: [account + "/wp-json/wc/v3/orders", {Authorization:"Basic " + Buffer.from(token + ":" + secret).toString("base64")},
          {modified_after:stamp,dates_are_gmt:"true",per_page:"50",page:String(page)}],
        nuvemshop: ["https://api.nuvemshop.com.br/v1/" + account + "/orders", {Authorization:"Bearer " + token,"User-Agent":"WordPane CRM (integracoes@wordpane.com)"},
          {updated_at_min:stamp,per_page:"50",page:String(page)}],
        mercadolivre: ["https://api.mercadolibre.com/orders/search", bearer,
          {seller:account,"order.date_last_updated.from":stamp,sort:"date_desc",limit:"50",offset:String((page-1)*50)}],
        lojaintegrada: ["https://api.awsli.com.br/v1/pedido/search", {Authorization:"Basic " + token},
          {limit:"50",offset:String((page-1)*50)}],
        yampi: ["https://api.dooki.com.br/v2/" + account + "/orders", {"User-Token":token,"User-Secret-Key":secret!},
          {limit:"50",page:String(page),include:"items,customer,status"}],
      } as const satisfies Record<typeof provider,readonly [string,Record<string,string>,Record<string,string>]>;
      const [base,headers,params] = endpoints[provider];
      const address = new URL(base);
      address.search = new URLSearchParams(params).toString();
      if (provider==="nuvemshop" && useAggregates) address.searchParams.set("aggregates","fulfillment_orders");
      const payload = await shopJson(address, headers).catch(error=>{
        if(provider!=="nuvemshop" || !useAggregates || !(error instanceof ShopSyncError) ||
          !/HTTP (400|403|422)\b/.test(error.message)) throw error;
        useAggregates=false;
        address.searchParams.delete("aggregates");
        return shopJson(address,headers);
      });
      const doc = obj(payload);
      const values = Array.isArray(payload) ? payload : doc.results ?? doc.objects ?? doc.data;
      if (!Array.isArray(values)) throw new ShopSyncError("A plataforma não retornou uma lista de pedidos.");
      items = rows(values);
      if (provider==="nuvemshop" && nuvemDetails>0) {
        // GET /orders only exposes partial fulfillment data. Enrich active
        // shipments first, with a shared budget for all pages and no fan-out.
        for (const item of items) {
          const id=str(item.id);
          if (!id || !/^\d{1,20}$/.test(id) || !needsNuvemDetail(item)) continue;
          await delay(500);
          const parcels=await nuvemParcels(source,id);
          if (!parcels) { nuvemDetails=0; break; }
          if (parcels.length) item.fulfillments=parcels;
          if (--nuvemDetails===0) break;
        }
      }
      more = provider === "mercadolivre" ? Number(obj(doc.paging).total) > page * 50
        : provider === "lojaintegrada" ? !!obj(doc.meta).next
        : provider === "yampi" && obj(obj(doc.meta).pagination).total_pages != null ? Number(obj(obj(doc.meta).pagination).total_pages)>page
        : items.length === 50;
      if (provider === "lojaintegrada") {
        const detailed: Json[] = [];
        for (let i=0;i<items.length;i+=5) {
          detailed.push(...await Promise.all(items.slice(i,i+5).map(async item=>{
            const number = str(item.numero);
            if (!number || !/^\d+$/.test(number)) return item;
            return obj(await shopJson(new URL("https://api.awsli.com.br/v1/pedido/" + number),headers));
          })));
        }
        items = detailed;
      }
      if (provider === "mercadolivre") {
        const batches: Json[] = [];
        for (let i=0;i<items.length;i+=5) {
          batches.push(...await Promise.all(items.slice(i,i+5).map(async item=>{
            const shipmentId = str(obj(item.shipping).id);
            if (shipmentId && /^\d+$/.test(shipmentId)) {
              try { item.shipment = await shopJson(new URL("https://api.mercadolibre.com/shipments/" + shipmentId),bearer); }
              catch { /* preservar o pedido quando a remessa estiver indisponível */ }
            }
            return item;
          })));
        }
        items = batches;
      }
    }
    yield items.flatMap(item => {
      const order = normalizeShopOrder(provider,item,account);
      return order ? [order] : [];
    });
    if (!more) return;
  }
  throw new ShopSyncError("O volume excedeu o limite desta sincronização. Alguns pedidos foram atualizados.");
}
