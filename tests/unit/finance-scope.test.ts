import postgres from "postgres";
import { expect, it, vi } from "vitest";
import { PG_CONNECTION_OPTIONS } from "@/lib/db";
import { dashboard, requireRecurringAccess } from "@/server/asaas/subscriptions";
import { financeLedger } from "@/server/asaas/finance";
import { financeSelections } from "@/server/asaas/finance-selection";

vi.mock("@/server/asaas/access", () => ({
  connection: async () => ({ environment: "sandbox" }),
  credentials: async () => ({ environment: "sandbox", key: "test" }),
}));

const url = new URL(process.env.DATABASE_URL || "postgresql://localhost/unused");
const enabled = process.env.ASAAS_POSTGRES_TEST === "1" &&
  ["127.0.0.1", "localhost"].includes(url.hostname) && !url.searchParams.has("host") &&
  /^\/qa_asaas_[a-z0-9_]+$/.test(url.pathname);

it.skipIf(!enabled)("aplica o escopo ao contato da negociação e ao destinatário sem ocultar vínculos externos", async () => {
  const sql = postgres(url.href, { max: 1, ...PG_CONNECTION_OPTIONS });
  const org = crypto.randomUUID(), visible = crypto.randomUUID(), privateId = crypto.randomUUID();
  const viewer = {
    organizationId: org, userId: "viewer", role: "agent", access: {
      memberId: "viewer", confidential: true,
      policy: { scope: "all" as const, triage: true, modules: { finance: "read" as const, contacts: "read" as const }, actions: [] },
    },
  };
  const transport = vi.fn(async (endpoint: string) => {
    const path = new URL(endpoint).pathname;
    if (path.endsWith("/customers/cus_external"))
      return Response.json({ id: "cus_external", name: "Pagador externo" });
    const id = path.match(/\/subscriptions\/(sub_\w+)/)?.[1];
    if (!id) throw new Error("Consulta inesperada");
    const customer = "cus_" + id.slice(4);
    return Response.json(path.endsWith("/payments")
      ? { data: [{ id: "pay_" + id, subscription: id, customer, value: 25, status: "PENDING", dueDate: "2026-11-01" }], hasMore: false }
      : { id, customer, value: 25, status: "ACTIVE", cycle: "MONTHLY" });
  });
  vi.stubGlobal("__wordpanecrmSql", sql);
  vi.stubGlobal("fetch", transport);
  try {
    await sql`insert into organization(id,name) values(${org},'Financeiro')`;
    await sql`insert into pipeline_stage(id,organization_id,name,position,kind) values(${org},${org},'Proposta',1,'open')`;
    for (const id of [visible, privateId]) {
      await sql`insert into contact(id,organization_id,wa_identity,name)
        values(${id},${org},${id},${id === privateId ? "Contato sigiloso" : "Cliente"})`;
      await sql`insert into conversation(id,organization_id,contact_id,crm_confidential)
        values(${id},${org},${id},${id === privateId})`;
      await sql`insert into lead(id,organization_id,contact_id,stage_id) values(${id},${org},${id},${org})`;
    }
    for (const [key, lead, recipient] of [
      ["allowed", visible, visible], ["hidden", privateId, visible], ["different", visible, privateId],
    ] as const) {
      await sql`insert into asaas_charge(id,organization_id,lead_id,conversation_id,environment,fingerprint,payer_key,
          amount_cents,description,due_date,billing_type,provider_id,payment_status,create_state)
        values(${crypto.randomUUID()},${org},${lead},${recipient},'sandbox',${key},'test',1000,'Teste','2026-11-01',
          'PIX',${"pay_" + key},'PENDING','ready')`;
      await sql`insert into recurring_billing(id,organization_id,environment,lead_id,delivery_conversation,
          client_name,description,terms_key,provider_id,state)
        values(gen_random_uuid(),${org},'sandbox',${lead},${recipient},'Cliente','Teste',${key},${"sub_" + key},'active'),
              (gen_random_uuid(),${org},'sandbox',${lead},null,'Cliente','Teste',${key + "-pending"},null,'requested')`;
    }
    await sql`insert into finance_selection(organization_id,environment,provider_id,title,contact_id,customer_id)
      values(${org},'sandbox','sub_external','Serviço',${privateId},'cus_external')`;
    const ledger = await financeLedger(viewer);
    const summary = await dashboard(viewer);
    expect(ledger.rows.map(r => r.id).sort()).toEqual(["pay_allowed", "pay_sub_allowed", "pay_sub_external"]);
    expect(summary.metrics.active).toBe(2);
    expect(summary.pending.map(row => row.lead)).toEqual([visible, visible]);
    expect(summary.rows.find(r => r.id === "sub_external")).toMatchObject({
      name: "Pagador externo", lead: null, contactId: null,
    });
    expect(transport.mock.calls.every(([endpoint]) => !/sub_(hidden|different)/.test(endpoint))).toBe(true);
    expect(JSON.stringify([ledger, summary])).not.toContain("Contato sigiloso");
    expect(JSON.stringify([ledger, summary])).not.toContain(privateId);
    const owner = { ...viewer, role: "owner" };
    expect((await financeLedger(owner)).rows).toHaveLength(7);
    expect((await dashboard(owner)).pending).toHaveLength(3);
    const check = (id: string, action: Parameters<typeof requireRecurringAccess>[3]) =>
      requireRecurringAccess(viewer, "sandbox", id, action);
    const [pending] = await sql`select id from recurring_billing
      where organization_id=${org} and terms_key='hidden-pending'`;
    if (!pending || !summary.pending[0]) throw new Error("Faltam solicitações de teste.");
    await expect(check(pending.id, "consultar")).rejects.toMatchObject({status: 404});
    await expect(check(summary.pending[0].id, "consultar")).resolves.toBeUndefined();
    for (const action of ["faturas", "reenviar", "encerrar"] as const) {
      await expect(check("sub_allowed", action)).resolves.toBeUndefined();
      await expect(check("sub_hidden", action)).rejects.toMatchObject({status: 404});
      await expect(check("sub_different", action)).rejects.toMatchObject({status: 404});
      await expect(check("sub_absent", action)).rejects.toMatchObject({status: 404});
    }
    await expect(check("sub_external", "faturas")).resolves.toBeUndefined();
    await expect(check("sub_external", "reenviar")).resolves.toBeUndefined();
    await expect(check("sub_external", "encerrar")).rejects.toMatchObject({status: 404});
    await expect(requireRecurringAccess(viewer, "production", "sub_allowed", "faturas"))
      .rejects.toMatchObject({status: 404});
    await sql`insert into finance_selection(organization_id,environment,provider_id,title)
      values(${org},'sandbox','sub_hidden','Assinatura restrita'),
            (${org},'sandbox','sub_different','Entrega restrita'),
            (${org},'sandbox','sub_allowed','Assinatura visível'),
            (${org},'sandbox','pay_hidden','Cobrança restrita'),
            (${org},'sandbox','pay_different','Cobrança com entrega restrita'),
            (${org},'sandbox','pay_allowed','Cobrança visível')`;
    await expect(check("sub_hidden", "faturas")).rejects.toMatchObject({status: 404});
    expect((await financeSelections(owner, "sandbox"))).toHaveLength(7);
    transport.mockClear();
    const linked = await financeLedger(viewer);
    expect(linked.choices.map(choice => choice.id).sort()).toEqual(["pay_allowed", "sub_allowed", "sub_external"]);
    expect((await dashboard(viewer)).rows.map(row => row.id).sort()).toEqual(["sub_allowed", "sub_external"]);
    expect(transport.mock.calls.every(([endpoint]) => !/(sub|pay)_(hidden|different)/.test(endpoint))).toBe(true);
  } finally {
    vi.unstubAllGlobals();
    try { await sql`delete from organization where id=${org}`; }
    finally { await sql.end(); }
  }
});
