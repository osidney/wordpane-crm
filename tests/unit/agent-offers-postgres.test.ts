import { expect, it, vi } from "vitest";
import postgres from "postgres";
import { createOffer } from "@/server/ai/sales-offers";
import { compose, suggest, type Offer } from "@/lib/agent-offers";
import { total } from "@/lib/proposals";
vi.mock("@/server/analytics/period", () => ({
  businessTimezone: async () => "America/Sao_Paulo",
}));
vi.mock("@/server/proposals/service", async original => ({
  ...await original<typeof import("@/server/proposals/service")>(),
  ProposalError: Error,
  prepareProposalWrite: async (
    _org: string,
    input: import("@/lib/proposals").ProposalInput,
  ) => ({
    title: input.title,
    contact_id: input.contactId,
    billing_type: "PIX",
    due_date: input.dueDate,
    valid_until: input.validUntil,
    total_cents: total(input.items),
    content: JSON.stringify(input),
    payer_snapshot: "{}",
  }),
}));
const a = crypto.randomUUID(),
  b = crypto.randomUUID();
const products = [
  { name: "Básico", id: a, unitCents: 1000, description: "" },
  { name: "Extra", id: b, unitCents: 1200, description: "" },
];
const order: Offer = {
  id: crypto.randomUUID(),
  discount: 10,
  items: products.map(({ id, unitCents }) => ({ id, unitCents, quantity: 2 })),
};
it("recalcula e rejeita duplicação, ambiguidade, descontos e preços inválidos", () => {
  const build = (input: Offer) => compose(input, products, "a", "2027-01-01");
  expect(total(build(order)!.items)).toBe(3960);
  expect(
    build({ ...order, items: [...order.items, ...order.items] }),
  ).toBeNull();
  expect(build({ ...order, discount: 51 })).toBeNull();
  expect(
    compose(
      order,
      [...products, { ...products[0]!, id: crypto.randomUUID() }],
      "a",
      "2027-01-01",
    ),
  ).toBeNull();
  expect(
    build({ ...order, items: [{ ...order.items[0]!, unitCents: 1 }] }),
  ).toBeNull();
});
it("só sugere itens compatíveis ativos, não recusados e ausentes", () => {
  const data = {
    agent: "a",
    limit: 10,
    products,
    pairs: [{ base: a, extra: b, reason: "Complemento" }],
    declined: [],
  };
  expect(suggest(data, [a])).toHaveLength(1);
  expect(suggest(data, [a, b])).toEqual([]);
  expect(suggest({ ...data, products: [products[0]!] }, [a])).toEqual([]);
  expect(suggest({ ...data, declined: [b] }, [a])).toEqual([]);
});
const url = process.env.AGENT_TEST_DB;
it.skipIf(!url)(
  "confirma alçada excepcional, revalida preços e evita duplicação",
  async () => {
    if (!url || new URL(url).hostname !== "127.0.0.1")
      throw Error("Exige banco descartável");
    const pg = postgres(url, { max: 4 }),
      db = globalThis as typeof globalThis & { __wordpanecrmSql?: typeof pg };
    db.__wordpanecrmSql = pg;
    const org = crypto.randomUUID(),
      id = crypto.randomUUID();
    try {
      await pg`insert into organization(id,name) values(${org},'Empresa')`;
      await pg`insert into "user"(id,name,email) values(${id},'QA',${id + "@example.invalid"})`;
      await pg`insert into contact(wa_identity,id,organization_id,name) values('1234',${id},${org},'Teste')`;
      await pg`insert into conversation(id,organization_id,contact_id) values(${id},${org},${id})`;
      for (const p of products)
        await pg`insert into proposal_product(id,organization_id,name,unit_cents) values(${p.id},${org},${p.name},${p.unitCents})`;
      const send = (approve: boolean) =>
        createOffer(org, id, id, order, approve);
      await expect(send(true)).rejects.toThrow();
      expect(await send(false)).toMatchObject({ approval: true, total: 3960 });
      const [first, second] = await Promise.all([send(true), send(true)]);
      expect(first).toEqual(second);
      expect(
        await pg`select status,total_cents from crm_proposal where organization_id=${org}`,
      ).toMatchObject([{ status: "draft", total_cents: 3960 }]);
      await pg`update proposal_product set unit_cents=99 where organization_id=${org}`;
      await expect(send(true)).rejects.toThrow();
    } finally {
      await pg`delete from crm_proposal where organization_id=${org}`;
      await pg`delete from organization where id=${org}`;
      await pg`delete from "user" where id=${id}`;
      delete db.__wordpanecrmSql;
      await pg.end();
    }
  },
);
