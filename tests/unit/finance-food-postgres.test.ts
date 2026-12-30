import postgres from "postgres";
import { expect, it, vi } from "vitest";
import { PG_CONNECTION_OPTIONS } from "@/lib/db";
import { financeLedger } from "@/server/asaas/finance";
import { saveFoodPix } from "@/server/food/payment";

const access = { environment: "sandbox" as const, key: "test" };
vi.mock("@/server/asaas/subscriptions", () => ({
  activeAccess: async () => access,
}));

const url = new URL(process.env.DATABASE_URL || "postgresql://localhost/unused");
const enabled = process.env.ASAAS_POSTGRES_TEST === "1" &&
  ["127.0.0.1", "localhost"].includes(url.hostname) && !url.searchParams.has("host") &&
  /^\/qa_asaas_[a-z0-9_]+$/.test(url.pathname);

it.skipIf(!enabled)("concilia somente pagamentos do cardápio da empresa e do ambiente ativos", async () => {
  const sql = postgres(url.href, { max: 1, ...PG_CONNECTION_OPTIONS });
  const org = crypto.randomUUID(), other = crypto.randomUUID();
  const session = { organizationId: org, role: "owner", userId: "owner" };
  const id = crypto.randomUUID(), shop = crypto.randomUUID(), otherShop = crypto.randomUUID();
  const data = { id: "pay_cardapio", value: 25.90, billingType: "PIX", status: "CONFIRMED",
    customer: "cus_example", externalReference: "food:" + id, dueDate: "2025-11-01", creditDate: "2025-11-03" };
  vi.stubGlobal("__wordpanecrmSql", sql);
  const transport = vi.fn(async () => Response.json({ ...data, status: "RECEIVED" }));
  vi.stubGlobal("fetch", transport);
  try {
    await sql`insert into organization (id,name) values (${org},'Loja'),(${other},'Outra')`;
    await sql`insert into settings_module (organization_id,module) values (${org},'food'),(${other},'food') on conflict do nothing`;
    await sql`insert into food_shop (id,organization_id,slug,name)
      values (${shop},${org},${shop},'Bistrô'),(${otherShop},${other},${otherShop},'Outra')`;
    for (const [tenant, store, order, environment, payment] of [
      [org, shop, id, "sandbox", null],
      [org, shop, crypto.randomUUID(), "production", "pay_outro_ambiente"],
      [other, otherShop, crypto.randomUUID(), "sandbox", "pay_outra_empresa"],
    ] as const) {
      await sql`insert into food_order
        (id,organization_id,shop_id,request_id,source,buyer_name,fulfillment,pay_method,payment_state,state,
        lines,subtotal,delivery_fee,total,estimate_at,was_pix_requested,pix_environment,provider_payment,asaas_status,asaas_due_date)
        values (${order},${tenant},${store},gen_random_uuid(),'whatsapp','Ana','pickup','pix','pending','awaiting',
          '[]',2590,0,2590,now(),true,${environment},${payment},'PENDING','2025-10-20')`;
    }
    expect((await financeLedger(session)).rows).toEqual([]);
    expect(await saveFoodPix(org, "sandbox", data.id, data.externalReference, access, data)).toBe(true);
    const first = (await financeLedger(session)).rows;
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({
      id: data.id, origin: "Cardápio", state: "confirmed", method: "Pix", due: data.dueDate,
      cents: 2590, orderUrl: "/cardapios?loja=" + shop + "&guia=pedidos&pedido=" + id + "#pedido",
    });
    expect(first[0]?.receivedOn).toBeUndefined();
    expect(transport).not.toHaveBeenCalled();
    expect(await saveFoodPix(org, "sandbox", data.id, data.externalReference, access)).toBe(true);
    expect((await financeLedger(session)).rows).toMatchObject([{ state: "received", receivedOn: data.creditDate }]);
    expect(transport).toHaveBeenCalledTimes(1);
    await sql`delete from settings_module where organization_id=${org} and module='food'`;
    expect((await financeLedger(session)).rows).toEqual([]);
  } finally {
    vi.unstubAllGlobals();
    try {
      await sql`delete from organization where id in (${org},${other})`;
    } finally {
      await sql.end();
    }
  }
});
