/**
 * QA dos serviços de venda em um PostgreSQL descartável, já migrado.
 * DATABASE_URL deve apontar para 127.0.0.1/wp_shares_agent, usuário wp_shares_agent.
 * Execute com tsx scripts/e2e-shop-assistance.ts e descarte o banco após o teste.
 * Não inicia workers nem acessa lojas, canais ou serviços externos.
 */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import type { SessionContext } from "@/lib/auth/session";
import type { ShopCatalogProduct } from "@/lib/shop-catalog";
import { GET as visit } from "@/app/loja/p/[key]/route";
import { getCatalogItem, listCatalog } from "@/server/shop-orders/catalog";
import { saveCatalogSettings, listCatalogSettings } from "@/server/shop-orders/catalog-settings";
import { claimCatalogSync, validateCatalogSnapshot } from "@/server/shop-orders/catalog-sync";
import { shopDesk, linkShopDeal, resolveOrderProducts, toggleFavorite } from "@/server/shop-orders/assistance";
import { claimShopShare, releaseShopShare, completeShopShare, prepareShopShare, storePerson, visitShopLink } from "@/server/shop-orders/shares";
import { shopResults } from "@/server/shop-orders/results";
import { contactShopOrders, saveShopConnection } from "@/server/shop-orders/service";
import { suggestedProducts, prepareAgentReply } from "@/server/shop-orders/ai";
import { hotmartPurchases } from "@/lib/shop-assistance";
import { digitalConnection, saveDigitalConnection, ingestDigitalOrder } from "@/server/shop-orders/digital/service";
import { decodeDigitalEvent } from "@/server/shop-orders/digital/payload";
import { normalizeShopOrder } from "@/server/shop-orders/providers";

const run = randomUUID().slice(0, 8);
const base = "https://crm.example.com";
const account = "https://shop.example.com";
const store = { provider: "woocommerce" as const, account, name: "Loja de teste" };
const filters = { kind: "store", query: "", sort: "all", page: 1 } as const;
const fakeKey = () => randomBytes(32).toString("base64");

function isolatedDatabase() {
  const url = new URL(process.env.DATABASE_URL ?? "about:blank");
  assert(["postgres:", "postgresql:"].includes(url.protocol) && url.hostname === "127.0.0.1" &&
    url.username === "wp_shares_agent" && url.pathname === "/wp_shares_agent" && !url.search && !url.hash,
    "Este teste aceita somente o PostgreSQL local descartável wp_shares_agent.");
  Object.assign(process.env, {
    APP_BASE_URL: base, ENCRYPTION_KEY: fakeKey(), BETTER_AUTH_SECRET: fakeKey(), META_WEBHOOK_VERIFY_TOKEN: fakeKey(),
  });
  return getSql();
}

async function seed(tenant: string) {
  const sql = getSql();
  const org = "org-" + tenant + run, user = "user-" + tenant + run, member = "m-" + tenant + run;
  const session: SessionContext = { userId: user, organizationId: org, role: "owner" };
  const chat = "chat-" + tenant + run, contact = "ct-" + tenant + run, stage = "open-" + tenant + run;
  await sql`insert into organization (id,name,slug) values (${org},${org},${org})`;
  await sql`insert into "user"(id,name,email) values (${user},'Teste',${user + "@example.com"})`;
  await sql`insert into member(id,user_id,organization_id,role) values (${member},${user},${org},'owner')`;
  await sql`insert into settings_module (organization_id,module) values (${org},'shop_orders')`;
  await sql`insert into contact(id,organization_id,name,wa_identity) values (${contact},${org},'Pessoa fictícia','5511000000000')`;
  await sql`insert into conversation(id,organization_id,contact_id) values (${chat},${org},${contact})`;
  await sql`insert into pipeline_stage(id,organization_id,name,position,kind,funnel_id)
    values (${stage},${org},'Entrada',0,'open','principal')`;
  await saveShopConnection(org, { ...store, credentials: { token: fakeKey(), secret: fakeKey() } });
  const [connection] = await listCatalogSettings(org);
  assert(connection && !connection.enabled);
  const connectionId = connection.id;
  assert.deepEqual(await saveCatalogSettings(org, { connectionId, enabled: true }), { refresh: true });
  assert((await claimCatalogSync({ orgId: org, connectionId }))?.connection_id === connectionId);
  assert.equal(await claimCatalogSync({ orgId: org, connectionId }), undefined);
  const product: ShopCatalogProduct = {
    productId: "10", externalId: "10:11", title: "Chá", variant: "Verde", sku: "CH-V", stock: 2, available: true,
    price: 24.50, currency: "BRL", imageUrl: null, url: account + "/cha/?cor=verde",
  };
  const items = validateCatalogSnapshot([
    product,
    { ...product, externalId: "10:12", variant: "Preto", sku: "CH-P", url: account + "/cha/?cor=preto" },
    { ...product, productId: "20", externalId: "20", variant: null, title: "Café", stock: 0, available: false },
  ]);
  for (const item of items) {
    await sql`insert into shop_catalog_item(organization_id,connection_id,external_id,data)
      values (${org},${connectionId},${item.externalId},${JSON.stringify(item)}::jsonb)`;
  }
  await sql`update shop_catalog_config set item_count=3,last_sync=now(),sync_started_at=null
    where organization_id=${org} and connection_id=${connectionId}`;
  const catalog = await listCatalog(org);
  assert.equal(catalog.length, 3);
  const available = catalog.find(i => i.externalId === "10:11")!;
  const unavailable = catalog.find(i => i.externalId === "20")!;
  assert(available?.id && unavailable?.id);
  return { org, user, member, session, chat, contact, connectionId, available, unavailable, stage };
}

async function main() {
  const sql = isolatedDatabase();
  try {
    const a = await seed("A"), b = await seed("B");
    const { org, user, member, session, chat, contact, connectionId, available, unavailable } = a;
    const id = available.id;
    const desk = () => shopDesk(session, chat, contact, filters);
    const report = () => shopResults(session, 30, "BRL");
    const send = (item: string, actor: string | null = user) => prepareShopShare(org, actor, chat, contact, item);
    assert.equal(await storePerson(session, chat, true), contact);
    assert.equal(await storePerson(session, b.chat), null);
    assert.equal(await getCatalogItem(org, b.available.id), null);
    assert.equal(await saveCatalogSettings(org, { connectionId: b.connectionId, enabled: false }), null);
    assert.equal(await send(b.available.id), null);
    assert.equal(await send(unavailable.id), null);
    assert.equal(await send(id, null), null);
    assert.equal((await listCatalog(org, { q: "cha" })).length, 2);
    assert.equal((await listCatalog(org, { aiOnly: true })).length, 0);
    assert.equal((await toggleFavorite(session, b.available.id, true)).status, 404);
    assert((await toggleFavorite(session, id, true)).ok);
    const favorites = await shopDesk(session, chat, contact, { ...filters, sort: "favorites" });
    assert.deepEqual(favorites.items.map(i => i.id), [id]);
    assert.equal(favorites.lastShare, null);
    await sql`update shop_catalog_config set last_sync=now()-interval '2 hours' where organization_id=${org}`;
    assert.equal(await send(id), null);
    await sql`update shop_catalog_config set last_sync=now() where organization_id=${org}`;
    console.log("OK • isolamento, disponibilidade, validade, favoritos e busca");

    const share = await send(id);
    assert(share && share.url.startsWith(base + "/loja/p/"));
    const key = share.url.split("/").at(-1)!;
    const click = (headers: Record<string,string> = {}) => visit(new Request(share.url, { headers }), { params: Promise.resolve({ key }) });
    const text = "Veja o produto " + share.url;
    const claim = () => claimShopShare(org, user, chat, share.shareId, text);
    assert.equal((await click()).status, 404);
    assert.equal(await claimShopShare(org, b.user, chat, share.shareId, text), false);
    assert.equal(await claimShopShare(org, user, chat, share.shareId, text + "/outro"), false);
    await sql`update shop_catalog_item set data=data||'{"available":false}'::jsonb where organization_id=${org} and id=${id}`;
    assert.equal(await claim(), false);
    await sql`update shop_catalog_item set data=data||'{"available":true,"price":31}'::jsonb where organization_id=${org} and id=${id}`;
    assert.equal(await claim(), false);
    await sql`update shop_catalog_item set data=data||'{"price":24.5}'::jsonb where organization_id=${org} and id=${id}`;
    assert.equal(await claimShopShare(org, user, chat, share.shareId, text + " " + share.url), false);
    assert.equal(await claim(), true);
    await releaseShopShare(org, chat, share.shareId);
    assert.equal((await Promise.all([claim(), claim()])).filter(Boolean).length, 1);
    const message = randomUUID();
    await sql`insert into message(id,organization_id,conversation_id,direction,status,text)
      values (${message},${org},${chat},'out','sent',${text})`;
    assert.equal(await completeShopShare(org, b.chat, share.shareId, message), false);
    assert.equal(await completeShopShare(org, chat, share.shareId, message), true);
    assert.equal(await completeShopShare(org, chat, share.shareId, message), false);
    assert.equal((await desk()).lastShare?.id, share.shareId);
    assert.equal((await desk()).items.find(i => i.id === id)?.sends, 1);
    const preview = await click({ "user-agent": "WhatsApp/2.0" });
    assert.equal(preview.status, 302);
    assert.equal(preview.headers.get("Location"), available.url);
    assert.equal((await report()).summary.clicked, 0);
    assert.equal((await click()).headers.get("Referrer-Policy"), "no-referrer");
    assert.equal(await visitShopLink(key, true), available.url);
    assert.equal((await report()).summary.clicked, 1);
    assert.equal((await shopResults(b.session, 30, "BRL")).summary.sends, 0);
    console.log("OK • reserva concorrente, mensagem simulada, último envio, redirecionamento e clique único");

    const restricted: SessionContext = {
      ...session, role: "member", access: { memberId: member, confidential: false,
        policy: { scope: "all", triage: true, modules: { inbox: "read" }, actions: [] } },
    };
    assert.equal(await storePerson(restricted, chat, true), null);
    assert.equal((await linkShopDeal(restricted, chat, contact, share.shareId, null)).status, 403);
    await assert.rejects(shopResults(restricted, 30, "BRL"), /shop_report_denied/);
    const link = (deal: string | null) => linkShopDeal(session, chat, contact, share.shareId, deal);
    assert.equal((await link("missing")).status, 409);
    const created = await link(null);
    assert.equal(created.status, 200, await created.clone().text());
    const { leadId } = await created.json();
    assert.equal((await (await link(null)).json()).leadId, leadId);
    assert.equal((await desk()).lastShare?.leadId, leadId);
    const deals = await sql`select amount_cents,deal_title from lead where organization_id=${org} and contact_id=${contact}`;
    assert.equal(deals.length, 1);
    assert.equal(deals[0]?.amount_cents, 2450);
    assert.equal(deals[0]?.deal_title, "Chá · Verde");
    const existing = randomUUID();
    await sql`insert into lead(id,organization_id,contact_id,stage_id,is_primary,deal_title)
      values (${existing},${org},${contact},${a.stage},false,'Outra venda')`;
    assert.equal((await (await link(existing)).json()).leadId, existing);
    assert.equal((await (await link(existing)).json()).leadId, existing);
    assert.equal((await desk()).lastShare?.leadId, existing);
    assert.equal((await sql`select 1 from lead_activity where lead_id=${existing} and kind='note'`).length, 1);
    assert.equal((await report()).summary.linked, 1);
    console.log("OK • criação idempotente, valor da negociação e vínculo a uma negociação existente");

    const label = randomUUID();
    await sql`insert into crm_label(organization_id,id,name,category,color) values (${org},${label},'Comprou chá','Cliente',1)`;
    await sql`insert into crm_label_rule(organization_id,label_id,event,terms,remove,hours,owner_id)
      values (${org},${label},'shop',array['chá'],false,24,${member})`;
    const counts = async () => {
      const [stats] = await sql`select
        (select count(*)::int from crm_contact_label where organization_id=${org} and contact_id=${contact} and label_id=${label}) labels,
        (select count(*)::int from crm_task where organization_id=${org} and creator_id=${member} and links->0->>'id'=${contact}) tasks`;
      return { labels: stats?.labels, tasks: stats?.tasks };
    };
    const purchase = async (orderId: string, variation: number, paid: boolean, name: string, refunded = false) => {
      const order = normalizeShopOrder("woocommerce", {
        id: orderId, status: refunded ? "refunded" : paid ? "completed" : "pending",
        currency: "BRL", total: "49.00", date_paid: paid ? new Date().toISOString() : null,
        line_items: [{ product_id: 10, variation_id: variation, name, quantity: 2 }],
      }, account);
      assert(order);
      await sql`insert into shop_order(organization_id,connection_id,external_id,number,contact_id,placed_at,data)
        values(${org},${connectionId},${orderId},${orderId},${contact},now(),${JSON.stringify(order)}::jsonb)
        on conflict(connection_id,external_id) do update set data=excluded.data`;
    };
    await purchase("1", 12, true, "Outro produto");
    await purchase("2", 11, false, "Chá");
    assert.equal((await report()).summary.orders, 0);
    assert.deepEqual(await counts(), { labels: 0, tasks: 0 });
    await purchase("2", 11, true, "Chá");
    await purchase("2", 11, true, "Chá");
    const summary = (await report()).summary;
    assert.equal(summary.orders, 1);
    assert.equal(summary.sends, 1);
    assert.equal(Number(summary.revenue), 49);
    assert.equal((await shopResults(session, 30, "USD")).summary.other, 1);
    assert.deepEqual(await counts(), { labels: 1, tasks: 1 });
    const { orders } = await contactShopOrders(org, contact, { kind: "all", query: "", page: 1 });
    await resolveOrderProducts(org, orders);
    assert.equal(orders.find(o => o.externalId === "2")?.items[0]?.itemId, id);
    assert.notEqual(orders.find(o => o.externalId === "1")?.items[0]?.itemId, id);
    await purchase("2", 11, true, "Chá", true);
    assert.equal((await report()).summary.orders, 0);
    assert.equal((await sql`select 1 from crm_contact_label where organization_id=${b.org}`).length, 0);
    console.log("OK • compra exata, reembolso, moeda, resultados, etiqueta e tarefa sem duplicação");

    await saveCatalogSettings(org, { connectionId, enabled: true, aiEnabled: true });
    assert.equal((await listCatalog(org, { aiOnly: true })).length, 2);
    await sql`update conversation set ai_enabled=true where organization_id=${org} and id=${chat}`;
    const inbound = async (text: string) => {
      await sql`insert into message(id,organization_id,conversation_id,direction,status,text)
        values (${randomUUID()},${org},${chat},'in','received',${text})`;
    };
    await inbound("Tem chá verde? Manda o link.");
    const suggestions = await suggestedProducts(org, chat, true);
    assert.equal(suggestions[0]?.id, id);
    assert.equal(suggestions[0]?.url, available.url);
    assert.deepEqual(await suggestedProducts(b.org, chat, true), []);
    const draft = "O chá verde está aqui.\n" + available.url;
    await assert.rejects(prepareAgentReply(org, chat, suggestions, draft + "&alterado=true"), /stale/);
    await sql`update shop_catalog_item set data=data||'{"price":31}'::jsonb where organization_id=${org} and id=${id}`;
    await assert.rejects(prepareAgentReply(org, chat, suggestions, draft), /stale/);
    await sql`update shop_catalog_item set data=data||'{"price":24.5}'::jsonb where organization_id=${org} and id=${id}`;
    const response = await prepareAgentReply(org, chat, suggestions, draft);
    assert(response?.text.startsWith("O chá verde está aqui.\n" + base + "/loja/p/"));
    assert(response);
    const aiMessage = randomUUID();
    await sql`insert into message(id,organization_id,conversation_id,direction,status,text,ai_generated)
      values (${aiMessage},${org},${chat},'out','sent',${response.text},true)`;
    assert(await completeShopShare(org, chat, response.id, aiMessage));
    assert.equal(await visitShopLink(response.text.split("/").at(-1)!, false), available.url);
    assert.equal((await report()).summary.ai, 1);
    const bot = await send(id, null);
    assert(bot);
    await saveCatalogSettings(org, { connectionId, enabled: true, aiEnabled: false });
    assert.equal(await claimShopShare(org, null, chat, bot.shareId, bot.url), false);
    assert.deepEqual(await suggestedProducts(org, chat, true), []);
    await assert.rejects(prepareAgentReply(org, chat, suggestions, draft), /stale/);
    await saveCatalogSettings(org, { connectionId, enabled: false });
    assert.equal(await visitShopLink(key, true), null);
    assert.equal((await listCatalog(org)).length, 0);
    assert.equal((await listCatalog(b.org)).length, 3);
    console.log("OK • sugestão e resposta da IA, revogação e desativação isolada da loja");

    const digital = { name: "Cursos", provider: "hotmart" as const, account: "Produtor" };
    const hotId = await saveDigitalConnection(org, { ...digital, secret: fakeKey() });
    await assert.rejects(saveCatalogSettings(org, { connectionId: hotId, enabled: true }), /Client ID/);
    const authorization = { clientId: fakeKey(), clientSecret: fakeKey() };
    await saveCatalogSettings(org, { connectionId: hotId, enabled: true, credentials: authorization, aiEnabled: true });
    const hot = { productId: "ucode-01", externalId: "ucode-01:off1", title: "Curso de cerâmica",
      variant: "Turma 1", sku: "off1", price: 59, currency: "BRL", stock: null, available: true,
      url: "https://pay.hotmart.com/P123A?off=off1", imageUrl: null };
    await sql`insert into shop_catalog_item(organization_id,connection_id,external_id,data)
      values (${org},${hotId},${hot.externalId},${JSON.stringify(hot)}::jsonb)`;
    await sql`update shop_catalog_config set item_count=1,last_sync=now(),last_attempt_at=now()
      where organization_id=${org} and connection_id=${hotId}`;
    const settings = await listCatalogSettings(org);
    assert(!JSON.stringify(settings).includes(authorization.clientSecret));
    assert(settings.find(i => i.id === hotId)?.fresh);
    const secret = fakeKey();
    assert.equal(await saveDigitalConnection(org, { ...digital, secret }), hotId);
    const source = await digitalConnection(hotId);
    assert(source && source.secret === secret);
    await inbound("Quero comprar o curso de cerâmica");
    assert.equal((await suggestedProducts(org, chat, true))[0]?.url, hot.url);
    await sql`update contact set phone='5511999990001' where organization_id=${org} and id=${contact}`;
    const event = {
      id: randomUUID(), event: "PURCHASE_APPROVED", creation_date: Date.now(), data: {
        access_status: "granted", buyer: { checkout_phone: "999990001", checkout_phone_code: "11" },
        product: { name: hot.title, ucode: hot.productId },
        purchase: { transaction: "HP01", offer: { code: hot.sku }, order_date: Date.now(),
          price: { value: 59, currency_value: "BRL" } },
      },
    };
    const purchaseEvent = decodeDigitalEvent("hotmart", event, Buffer.from(JSON.stringify(event)));
    assert(purchaseEvent);
    assert.equal(await ingestDigitalOrder(source.row, purchaseEvent), "ok");
    assert.equal(await ingestDigitalOrder(source.row, purchaseEvent), "duplicate");
    const course = await shopDesk(session, chat, contact, { ...filters, kind: "digital" });
    assert.equal(course.items[0]?.accessUrl, hotmartPurchases);
    assert(course.items[0]?.purchased);
    assert.equal((await suggestedProducts(org, chat, true))[0]?.url, "");
    const digitalOrders = await contactShopOrders(org, contact, { kind: "digital", query: "", page: 1 });
    await resolveOrderProducts(org, digitalOrders.orders);
    assert.equal(digitalOrders.orders[0]?.items[0]?.itemId, course.items[0]?.id);
    assert.equal(digitalOrders.orders[0]?.accessUrl, hotmartPurchases);
    await saveCatalogSettings(org, { connectionId: hotId, enabled: true, credentials: { ...authorization, clientSecret: fakeKey() } });
    assert.equal((await listCatalog(org)).length, 0);
    await saveShopConnection(b.org, { ...store, credentials: { token: fakeKey(), secret: fakeKey() } });
    assert.equal((await listCatalog(b.org)).length, 0);
    console.log("OK • Hotmart, oferta exata, acesso, compra sem revenda e rotação independente das credenciais");
  } finally {
    await sql.end();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
