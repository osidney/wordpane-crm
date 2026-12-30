import { expect, it, vi } from "vitest";
import type { Decision } from "@/lib/agent-team";
import { decryptSecret, type EncryptedValue } from "@/lib/crypto";
import { generate, valid } from "@/server/ai/team-engine";
import { auditTurn } from "@/server/ai/supervisor-audit";

const stub = vi.hoisted(() => ({
  sql: vi.fn(), published: vi.fn(), model: vi.fn(), catalog: vi.fn(),
}));
vi.mock("@/lib/db", async original => ({
  ...await original<typeof import("@/lib/db")>(),
  getSql: () => Object.assign(stub.sql, {
    begin: (run: (query: typeof stub.sql) => unknown) => run(stub.sql),
  }),
}));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64") }),
}));
vi.mock("@/lib/ai", () => ({ chatJson: stub.model }));
vi.mock("@/server/ai/team-store", () => ({
  published: stub.published,
  context: async () => ({ live: true, latest: "msg", stage: "", hour: 14, channel: "wa" }),
}));
vi.mock("@/server/ai/knowledge-search", () => ({ searchSources: async () => [] }));
vi.mock("@/server/ai/supervisor-alerts", () => ({ alertIncident: vi.fn() }));
vi.mock("@/server/ai/supervisor-queue", () => ({ shouldPause: async () => false }));
vi.mock("@/server/ai/goal-guidance", () => ({ goalGuidance: async () => "" }));
vi.mock("@/server/bot/catalog", () => ({ loadAgentCatalog: stub.catalog }));
vi.mock("@/server/shop-orders/ai", () => ({
  suggestedProducts: async () => [], productFacts: () => "", shopChoice: () => null,
}));

it("preserva a fonte cifrada para auditoria e invalida o envio se uma condição omitida mudar", async () => {
  const agent = { id: "a", name: "Lia", permissions: ["catalog"], enabled: true };
  stub.published.mockResolvedValue({ revision: 1, config: {
    enabled: true, agents: [agent], channels: { wa: "copilot" },
    rules: [{ enabled: true, agent: "a", from: 0, until: 24 }],
  } });
  const question = "Quanto custa o Plano Horizonte?";
  const prompt = "Plano Horizonte · R$ 249,90";
  const product = { id: "p", name: "Plano Horizonte", cents: 24990, description: "Fidelidade de 6 meses." };
  stub.catalog.mockResolvedValue({ prompt, products: [product] });
  const result = { action: "none", detail: "", summary: "", reply: "Plano Horizonte custa R$ 249,90." };
  stub.model.mockResolvedValueOnce({ ok: true, data: result }).mockResolvedValueOnce({
    ok: true, data: { risk: "baixo", category: "Sem desvio", finding: "Valor correto",
      evidence: "Conforme catálogo", recommendation: "" },
  });
  let audit: EncryptedValue | undefined;
  stub.sql.mockImplementation(async (parts: TemplateStringsArray, ...values: string[]) => {
    const query = parts.join("?");
    if (query.includes("set audit_sources=")) audit = JSON.parse(values[0]!);
    if (query.includes("from agent_turn")) return [{
      state: "pending", audit_sources: audit, conversation_id: "thread", message_id: "msg",
      agent: "a", revision: 1, channel: "wa", mode: "copilot", stage: "", result, question,
    }];
    if (query.includes("insert into agent_incident")) return [{ turn_id: "turn" }];
    return [];
  });
  await generate("org", { agent, mode: "copilot" } as Decision, question,
    { id: "thread", turn: "turn", ficha: {} });
  expect(JSON.stringify(audit)).not.toContain("Horizonte");
  const snapshot = JSON.parse(decryptSecret(audit!));
  expect(snapshot.catalog).toBe(prompt);
  expect(snapshot.catalogDigest).toMatch(/^[a-f0-9]{64}$/);
  expect(await valid("org", "turn")).not.toBeNull();
  await auditTurn("org", "turn", true);
  const input = JSON.parse(stub.model.mock.calls[1]![1][1].content);
  expect(input.fontes.catalog).toBe(prompt);
  expect(input.fontes).not.toHaveProperty("catalogDigest");
  product.description = "Fidelidade de 12 meses.";
  expect(await valid("org", "turn")).toBeNull();
});
