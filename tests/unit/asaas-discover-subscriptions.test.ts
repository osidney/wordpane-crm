import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { presets } from "@/lib/auth/crm-access";
import { discoverSubscriptions, readImportSnapshot } from "@/server/asaas/discover-subscriptions";

const fixtures = vi.hoisted(() => ({
  tracked: [] as unknown[],
  payers: [] as unknown[],
  contacts: [] as unknown[],
  queries: [] as { text: string; values: unknown[] }[],
}));

vi.mock("@/lib/db", async (original) => ({
  ...await original<typeof import("@/lib/db")>(),
  getSql: () => (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.join("?").trim();
    if (text.startsWith("p.archived_at")) return text;
    fixtures.queries.push({ text, values });
    if (text.includes("from finance_selection")) return fixtures.tracked;
    if (text.includes("from asaas_payer_link")) return fixtures.payers;
    if (text.includes("from contact p")) return fixtures.contacts;
    throw new Error("Consulta inesperada");
  },
}));
vi.mock("@/lib/crypto", () => ({ decryptSecret: (value: string) => value }));
vi.mock("@/server/asaas/access", () => ({
  connection: async () => ({ environment: "sandbox" }),
  credentials: async () => ({ environment: "sandbox", key: "demo" }),
}));

const actor = { role: "owner", userId: "operator", organizationId: "org-demo" };
const access = { environment: "sandbox" as const, key: "demo" };
const sub = {
  id: "sub_local_uuid-a", customer: "cus_exemplo", description: " Plano ",
  status: "ACTIVE", cycle: "MONTHLY", value: 59.9, externalReference: "identificador-interno",
};
const payer = {
  id: sub.customer, name: "Cliente de exemplo", cpfCnpj: "123.456.789-01",
  phone: "55555555", email: "demo@example.invalid",
};
const invoice = { invoiceNumber: "0000451", customer: sub.customer, subscription: sub.id };
const directory = { id: "contact", name: "Exemplo", directory_profile: JSON.stringify({ cpfCnpj: "12345678901" }) };
const remote = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
function replies(...data: unknown[]) {
  for (const payload of data)
    remote.mockResolvedValueOnce(payload instanceof Response ? payload : Response.json(payload));
}

beforeEach(() => {
  remote.mockReset();
  remote.mockImplementation(async () => Response.json({}, { status: 500 }));
  vi.stubGlobal("fetch", remote);
  for (const values of Object.values(fixtures)) values.length = 0;
});
afterEach(() => vi.unstubAllGlobals());

describe("Descoberta de assinaturas Asaas", () => {
  it("lê 19 assinaturas em uma página, consulta cada pagador uma vez e omite dados sensíveis", async () => {
    const data = Array.from({ length: 19 }, (_, i) => ({ ...sub, id: "sub_" + i, externalReference: "ref_" + i }));
    replies({ data, hasMore: true }, payer);
    fixtures.tracked.push({ provider_id: "sub_1" }, { provider_id: null, ref: "ref_2" });
    fixtures.contacts.push(directory);
    const page = await discoverSubscriptions(actor, 25);
    expect(page).toMatchObject({ canLinkContacts: true, environment: "sandbox", hasMore: true, nextOffset: 44 });
    expect(page.items).toHaveLength(19);
    expect(page.items.filter((item) => item.linked).map((item) => item.id)).toEqual(["sub_1", "sub_2"]);
    expect(page.items[0]).toMatchObject({
      match: "document", contact: { id: directory.id, name: directory.name },
      description: "Plano", name: payer.name, lastFour: "8901", nextDueDate: null,
    });
    for (const secret of [payer.phone, payer.email, payer.cpfCnpj, "12345678901", "ref_1", "directory_profile"])
      expect(JSON.stringify(page)).not.toContain(secret);
    expect(remote.mock.calls.map(([url, init]) => [new URL(url).pathname + new URL(url).search, init.method, init.body]))
      .toEqual([["/v3/subscriptions?limit=25&offset=25", "GET", undefined], ["/v3/customers/cus_exemplo", "GET", undefined]]);
    expect(fixtures.queries.every(({ text, values }) =>
      text.startsWith("select") && values.includes(actor.organizationId))).toBe(true);
    expect(fixtures.queries[0]?.values.slice(0, 5)).toEqual(["org-demo", "sandbox", data.map(s => s.id), "org-demo", "sandbox"]);
    expect(fixtures.queries[1]?.values).toEqual(["org-demo", "sandbox", [payer.id]]);
  });

  it("reaproveita um vínculo explícito, rejeita vínculo ausente ou divergente e não resolve homônimos", async () => {
    const read = async () => {
      replies({ data: [sub], hasMore: false }, payer);
      return (await discoverSubscriptions(actor, 0)).items[0];
    };
    fixtures.contacts.push({ id: "a", name: payer.name }, { ...directory, id: "b" }, directory);
    expect(await read()).toMatchObject({ match: "ambiguous", contact: null });
    fixtures.payers.push({ customer_id: sub.customer, contact_id: "contact" });
    expect(await read()).toMatchObject({ match: "payer", contact: { id: directory.id } });
    fixtures.contacts.pop();
    expect(await read()).toMatchObject({ match: "conflict", contact: null });
    fixtures.contacts.push({ ...directory, details: JSON.stringify({ cpfCnpj: "00123456000177" }) });
    expect(await read()).toMatchObject({ match: "conflict", contact: null });
    fixtures.payers.length = 0;
    fixtures.contacts.splice(1);
    expect(await read()).toMatchObject({ match: "missing", contact: null });
    fixtures.contacts.push({ id: "c", name: "Outro exemplo", details: directory.directory_profile });
    expect(await read()).toMatchObject({ match: "document", contact: { id: "c" } });
  });

  it("não sugere contato por documento quando a leitura é parcial", async () => {
    replies({ data: [sub], hasMore: false }, payer);
    fixtures.contacts.push(directory, { id: "b", directory_profile: "corrompido" });
    expect(await discoverSubscriptions(actor, 0)).toMatchObject({
      items: [{ match: "missing", contact: null }], warning: expect.stringMatching(/documentos/),
    });
  });

  it("exige operação no Financeiro e acesso irrestrito a Contatos para sugerir vínculos", async () => {
    await expect(discoverSubscriptions({ ...actor, role: "member" }, 0)).rejects.toMatchObject({ status: 403 });
    expect(remote).not.toHaveBeenCalled();
    for (const policy of [presets.Financeiro!, { ...presets.Gestor!, scope: "mine" as const }]) {
      replies({ data: [sub], hasMore: false }, payer);
      const session = { ...actor, role: "member", access: { memberId: "m", policy, confidential: false } };
      expect(await discoverSubscriptions(session, 0)).toMatchObject({
        canLinkContacts: false, items: [{ match: "missing", contact: null }],
      });
    }
    expect(fixtures.queries.every(({ text }) => text.includes("finance_selection"))).toBe(true);
  });

  it("pesquisa a fatura por página e usa exclusivamente a referência da cobrança no Asaas", async () => {
    replies({ data: [{ ...invoice, invoiceNumber: 1451 }], hasMore: true },
      { data: [invoice], hasMore: false }, sub, payer);
    expect(await discoverSubscriptions(actor, 0, "451")).toMatchObject({
      items: [], hasMore: true, nextOffset: 1, warning: expect.stringMatching(/parcial/),
    });
    const page = await discoverSubscriptions(actor, 1, "451");
    expect(page.items).toMatchObject([{ id: sub.id, invoiceNumber: invoice.invoiceNumber }]);
    expect(remote.mock.calls.map(([url]) => url.replace(/^.*\/v3/, ""))).toEqual([
      "/payments?limit=100&offset=0", "/payments?limit=100&offset=1",
      "/subscriptions/" + sub.id, "/customers/" + sub.customer,
    ]);
  });

  it("não associa cobranças avulsas, excluídas ou de pagador divergente", async () => {
    replies({ data: [{ ...invoice, subscription: null }], hasMore: false },
      { data: [{ ...invoice, deleted: true }], hasMore: false },
      { data: [invoice], hasMore: false }, { ...sub, customer: "cus_outro" });
    expect(await discoverSubscriptions(actor, 0, "451")).toMatchObject({
      items: [], warning: expect.stringMatching(/não está vinculada/),
    });
    expect((await discoverSubscriptions(actor, 0, "451")).items).toEqual([]);
    await expect(discoverSubscriptions(actor, 0, "451")).rejects.toThrow("diverge");
  });

  it("trata exclusões, valores incompatíveis e falha de cliente sem perder a lista", async () => {
    replies({ data: [sub, sub, { ...sub, id: "sub_b", deleted: true }, { ...sub, id: "sub_c", value: -1 }], hasMore: true },
      new Response(null, { status: 403 }));
    const page = await discoverSubscriptions(actor, 0);
    expect(page).toMatchObject({ nextOffset: 4, items: [{ id: sub.id, name: sub.customer, match: "missing" }] });
    expect(page.warning).toMatch(/incompatíveis.*pagadores/);
  });

  it("normaliza a confirmação, recusa identificador divergente, página sem avanço e entrada inválida", async () => {
    replies(sub, { ...sub, id: "sub_outro" }, { ...sub, deleted: true }, { data: [], hasMore: true });
    expect(await readImportSnapshot(access, sub.id)).toMatchObject({
      id: sub.id, nextDueDate: null, description: "Plano", externalReference: sub.externalReference,
    });
    await expect(readImportSnapshot(access, sub.id)).rejects.toThrow("removida");
    await expect(readImportSnapshot(access, sub.id)).rejects.toThrow("removida");
    await expect(discoverSubscriptions(actor, 0)).rejects.toThrow("página vazia");
    await expect(readImportSnapshot(access, "451")).rejects.toMatchObject({ status: 422 });
    await expect(discoverSubscriptions(actor, 0, "42/53")).rejects.toMatchObject({ status: 422 });
    expect(remote).toHaveBeenCalledTimes(4);
  });
});
