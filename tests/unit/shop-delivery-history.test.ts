import postgres from "postgres";
import { describe, expect, it, vi } from "vitest";
import type { ShopDeliveryEvent, ShopOrder } from "@/lib/shop-orders";
import { mergeDeliveryHistory, mergeParcelTracking } from "@/server/shop-orders/delivery-history";

const at = (hour: number) => "2026-11-12T" + hour + ":00:00.000Z";
const event = (step: ShopDeliveryEvent["step"], hour?: number, code = "AA1"): ShopDeliveryEvent =>
  ({step, at: hour ? at(hour) : null, code});

describe("histórico de entrega", () => {
  it("preserva o histórico anterior se a consulta atual omitir o rastreio", () => {
    const history = [event("preparing"), event("shipped", 10), event("transit")];
    expect(mergeDeliveryHistory(history)).toEqual(history);
    expect(mergeDeliveryHistory(history, history)).toEqual(history);
    expect(mergeDeliveryHistory()).toEqual([]);
  });
  it("completa datas, elimina replays e ordena inclusive retornos atrasados", () => {
    const history = [event("shipped"), event("out_for_delivery", 13)];
    const later = [event("shipped", 11), event("shipped"), event("transit", 12),
      {...event("shipped"), at:"2026-11-12T08:00:00-03:00"}];
    expect(mergeDeliveryHistory(history, later)).toEqual([event("shipped", 11), event("transit", 12), event("out_for_delivery", 13)]);
  });
  it("insere eventos anteriores divulgados depois sem deslocar o último status sem data", () => {
    const current = event("out_for_delivery");
    const history = [event("shipped", 10),event("transit",11),current];
    expect(mergeDeliveryHistory([current],history)).toEqual(history);
    expect(mergeDeliveryHistory(history,[current])).toEqual(history);
  });
  it("mantém tentativas e remessas distintas sem deduzir uma entrega total", () => {
    const a = event("attempted", 12);
    const b = event("attempted", 13);
    const c = event("delivered", 14, "BB2");
    expect(mergeDeliveryHistory([a], [b, c, a, b])).toEqual([a, b, c]);
    expect(mergeDeliveryHistory([a], [event("attempted",12,"BB2")])).toHaveLength(2);
  });
  it("atualiza o link pelo código sem trocar caixas entre si", () => {
    const a = {code:"AA1",url:"https://loja.example.com/a"};
    const b = {code:"BB2",url:"https://loja.example.com/b"};
    const changed = {...a, url:a.url+"2"};
    expect(mergeParcelTracking([a,b], [changed])).toEqual([changed,b]);
    expect(mergeParcelTracking([a,b], [{...a,url:null},{...b,code:null}])).toEqual([a,b]);
  });
});

// This test requires its own disposable database. No requests leave the process.
const database = process.env.DATABASE_URL;
const isolated = database && /^postgres(?:ql)?:\/\/wp_order_history:[^@]+@127\.0\.0\.1:\d+\/wp_order_history$/.test(database);
it.runIf(isolated)("persiste o histórico na sincronização e reconsulta somente a remessa ativa", async () => {
  const sql = postgres(database!, {max:1});
  const db = await import("@/lib/db");
  const crypto = await import("@/lib/crypto");
  const api = await import("@/server/shop-orders/providers");
  const {syncShopOrders, contactOrderSummary} = await import("@/server/shop-orders/service");
  const id = "979f7b92-c259-446d-8fcb-4764d36c04fa";
  try {
    vi.spyOn(db,"getSql").mockReturnValue(sql);
    vi.spyOn(crypto,"decryptSecret").mockReturnValue('{"token":"example"}');
    await sql.unsafe(`
      create temp table settings_module(organization_id text,module text);
      create temp table shop_order_connection(organization_id text,id uuid,provider text,account text,
        last_sync timestamptz,sync_started_at timestamptz,last_attempt_at timestamptz,mode text,sync_error text,credentials jsonb);
      create temp table shop_order(organization_id text,connection_id uuid, external_id text,number text, contact_id text,
        placed_at timestamptz, updated_at timestamptz,data jsonb,primary key(connection_id,external_id));
      insert into settings_module values('org','shop_orders');`);
    await sql`insert into shop_order_connection(organization_id,id,provider,account,mode)
      values ('org',${id},'nuvemshop','123','store')`;
    const tracking = [{code:"AA1",url:"https://loja.example.com/antigo"}];
    const payload = (time:number, deliveryEvents:ShopDeliveryEvent[]):ShopOrder => ({
      externalId:"111",number:"1",placedAt:new Date().toISOString(),updatedAt:at(time),phone:null,
      status:"Em aberto",payment:"Pago",shipping:"Enviado",tracking,amount:5,currency:"BRL",items:[],url:null,deliveryEvents,
    });
    let page = [payload(11,[event("shipped",11)])];
    vi.spyOn(api,"pullShopOrders").mockImplementation(async function*(){yield page;});
    const refresh = vi.spyOn(api,"pullNuvemDelivery").mockResolvedValue({
      deliveryEvents:[event("out_for_delivery",13)],shipping:"Em rota de entrega",
      tracking:[{code:"AA1",url:"https://loja.example.com/novo"}],
    });
    await syncShopOrders("org",id);
    page = [payload(12,[event("transit",12)]),payload(11,[event("returned",11)])];
    await syncShopOrders("org",id);
    expect(refresh).not.toHaveBeenCalled();
    page = [];
    await syncShopOrders("org",id);
    expect(refresh).toHaveBeenCalledTimes(1);
    const [row] = await sql`select data from shop_order`;
    expect(row?.data).toMatchObject({
      deliveryEvents:[event("shipped",11),event("transit",12),event("out_for_delivery",13)],
      shipping:"Em rota de entrega",tracking:[{code:"AA1",url:"https://loja.example.com/novo"}],
    });
    await sql`update shop_order set contact_id='cliente' where organization_id='org' and external_id='111'`;
    await sql`insert into shop_order(organization_id, connection_id, external_id, number, contact_id, placed_at, data)
      select 'org', ${id}, 'extra-' || n, n::text, 'cliente', now()+interval '1 day', '{"status":"Entregue"}'::jsonb
      from generate_series(1, 40) n`;
    expect(await contactOrderSummary("org", "cliente")).toMatchObject({
      count: 41, active: { connectionId: id, externalId: "111", number: "1", label: "Em rota de entrega" },
    });
    expect(await contactOrderSummary("outra", "cliente")).toEqual({ count: 0, active: null });
    expect(await contactOrderSummary("org", "outro")).toEqual({ count: 0, active: null });
    await sql`update shop_order set data = data || '{"status":"Entregue"}'::jsonb where external_id='111'`;
    expect(await contactOrderSummary("org", "cliente")).toEqual({ count: 41, active: null });
  } finally {
    vi.restoreAllMocks();
    await sql.end();
  }
});
