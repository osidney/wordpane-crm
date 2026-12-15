import { describe, expect, it, vi, beforeEach } from "vitest";
import type { Agent } from "@/lib/agent-team";
import { visibleSources } from "@/server/ai/knowledge";
import { privateSourceId, searchSources } from "@/server/ai/knowledge-search";

vi.mock("@/server/ai/knowledge", () => ({ visibleSources: vi.fn() }));
const visible = vi.mocked(visibleSources);
const agent: Agent = {
  id: "1",
  name: "A",
  role: "Vendas",
  enabled: true,
  permissions: ["knowledge"],
  knowledge: "",
  model: "",
  tone: "",
  cost: 0,
  instructions: "",
};
const source = {
  id: "base",
  name: "Termos",
  version: 1,
  body: "Reembolso em sete dias.",
};
beforeEach(() => {
  visible.mockReset().mockResolvedValue([source]);
});

describe("Busca local de conhecimento", () => {
  it.each([
    ["Quero meu dinheiro de volta", "Reembolso em sete dias.", "reembolso"],
    [
      "Quanto demora para chegar?",
      "Prazo de entrega de até 3 dias.",
      "entrega",
    ],
    ["Qual o custo?", "Preço mensal de R$ 50.", "preço"],
  ])(
    "encontra a paráfrase %s sem termos coincidentes",
    async (query, body, label) => {
      visible.mockResolvedValue([{ ...source, id: label, body }]);
      expect(await searchSources("org", agent, query, false)).toEqual([]);
      const hits = await searchSources("org", agent, query);
      expect(hits).toHaveLength(1);
      expect(hits[0]).toMatchObject({
        id: label,
        source: "Termos",
        version: 1,
        chunk: 1,
        part: body,
        matched: [],
        semantic: expect.arrayContaining([label]),
      });
      expect(await searchSources("org", agent, "astronomia")).toEqual([]);
    },
  );
  it("revalida escopo, versões e organização mesmo com índice quente", async () => {
    const query = "estorno";
    expect(await searchSources("empresa1", agent, query)).toHaveLength(1);
    visible.mockResolvedValueOnce([{ ...source, body: "Planos anuais" }]);
    expect(await searchSources("empresa2", agent, query)).toEqual([]);
    visible.mockResolvedValueOnce([
      { ...source, version: 2, body: "Estorno imediato" },
    ]);
    expect((await searchSources("empresa1", agent, query))[0]).toMatchObject({
      part: "Estorno imediato",
      version: 2,
    });
    visible.mockResolvedValueOnce([]);
    expect(await searchSources("empresa1", agent, query)).toEqual([]);
    expect(visible).toHaveBeenCalledTimes(4);
  });
  it("mantém as fontes privadas sem consultar bases compartilhadas quando falta permissão", async () => {
    const doc = { name: "Interno", body: "Reembolso integral" };
    const restricted: Agent = {
      ...agent,
      permissions: [],
      policy: { documents: [doc] },
    };
    expect((await searchSources("org", restricted, "estorno"))[0]?.id).toBe(
      privateSourceId(doc),
    );
    doc.body = "Cronograma";
    expect(await searchSources("org", restricted, "estorno")).toEqual([]);
    expect(
      await searchSources("org", { ...agent, enabled: false }, "estorno"),
    ).toEqual([]);
    expect(visible).not.toHaveBeenCalled();
  });
});
