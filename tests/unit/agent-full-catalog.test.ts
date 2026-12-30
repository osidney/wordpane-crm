import { beforeEach, expect, it, vi } from "vitest";
import { assessEvidence } from "@/lib/agent-evidence";
import type { Agent } from "@/lib/agent-team";
import { canShareBrief } from "@/lib/agent-brief";
import { commercialFacts, commercialSnapshot } from "@/server/ai/current-sources";
import { agentCatalog } from "@/server/bot/catalog";

const { sql, enabled } = vi.hoisted(() => ({ sql: vi.fn(), enabled: vi.fn() }));
vi.mock("@/lib/db", () => ({ getSql: () => sql }));
vi.mock("@/server/proposals/access", () => ({ proposalsEnabled: enabled }));
vi.mock("@/server/ai/knowledge", () => ({ visibleSources: async () => [] }));
vi.mock("@/server/ai/knowledge-search", () => ({ privateSourceId: () => "" }));
vi.mock("@/server/commerce/ai", () => ({ portalOffers: async () => "" }));

const agent = { permissions: ["catalog"] } as Agent;
const product = {
  id: "a",
  name: "Plano Horizonte",
  cents: 24990,
  description: "Atendimento. ".repeat(26) + "Fidelidade de 6 meses.",
};
beforeEach(() => {
  enabled.mockReset().mockResolvedValue(true);
  sql.mockReset().mockResolvedValue([product]);
});

it("preserva as condições após o caractere 240 no simulador e na conversa", async () => {
  const facts = await commercialFacts("empresa", agent);
  expect(facts.prompt).toContain("Fidelidade de 6 meses.");
  expect(facts.entries[0]?.terms).toBe(product.description);
  expect(await commercialFacts("empresa", agent, "conversa")).toEqual(facts);
  const [query, id] = sql.mock.calls[0]!;
  expect(id).toBe("empresa");
  const expression = query.join("?");
  expect(expression).toContain(
    "organization_id=? and archived_at is null order by name,id limit 30",
  );
  expect(expression).not.toMatch(/left\s*\(description/i);
  const check = (months: number) =>
    assessEvidence({
      ...facts,
      hits: [],
      text: "Quanto custa o Plano Horizonte?",
      reply: "Plano Horizonte custa R$ 249,90 por mês, com fidelidade de " + months + " meses.",
    });
  expect(check(6).outcome).toBe("verified");
  expect(check(9)).toMatchObject({ outcome: "blocked", reason: "condition" });
});

it("limita o texto do modelo e mantém a validação e a comparação de todas as entradas", async () => {
  const products = Array.from({ length: 30 }, (_, i) => ({
    ...product,
    id: String(i),
    name: "Plano " + i,
    description: "Vantagens comerciais. ".repeat(48) + "Fidelidade de 6 meses.",
  }));
  sql.mockResolvedValue(products);
  const facts = await commercialFacts("empresa", agent);
  expect(facts.prompt.length).toBeLessThanOrEqual(12000);
  expect(facts.prompt.match(/Fidelidade de 6 meses\./g)).toHaveLength(30);
  expect(facts.prompt).toContain("Plano 29");
  expect(facts.entries.map((p) => p.terms)).toEqual(
    products.map((p) => p.description),
  );
  const original = { catalog: facts.prompt, catalogDigest: commercialSnapshot(facts) };
  expect(commercialSnapshot(await commercialFacts("empresa", agent))).toBe(
    original.catalogDigest,
  );
  products[29]!.description +=
    " Informação complementar que não cabe no resumo para o modelo.";
  const changed = await commercialFacts("empresa", agent);
  expect(changed.prompt).toBe(facts.prompt);
  const now = { catalog: changed.prompt, catalogDigest: commercialSnapshot(changed) };
  expect(now.catalogDigest).not.toBe(original.catalogDigest);
  expect(canShareBrief(original, { ...original })).toBe(true);
  expect(canShareBrief({ catalog: facts.prompt }, now)).toBe(false);
  expect(canShareBrief(original, now)).toBe(false);
});

it.each([
  ["Plano especial (valor sob consulta)", "Definido após reunião."],
  ["Plano livre", "Preço a combinar."],
  ["Plano para equipes", "1 mês sem custo."],
  ["Plano personalizado", "Não é gratuito."],
  ["Plano gratuito", "O plano não é gratuito após a primeira semana."],
  ["Plano com material gratuito", "Inclui uma cortesia."],
  ["Plano flexível", ""],
])("não transforma cadastro sem preço em oferta gratuita de %s", async (name, description) => {
  sql.mockResolvedValue([{ ...product, name, description, cents: 0 }]);
  const facts = await commercialFacts("empresa", agent);
  expect(facts.entries[0]?.cents).toBeNull();
  expect(facts.prompt).toContain("Preço sob consulta");
  expect(facts.prompt).not.toMatch(/R\$\s*0,00/);
  expect(
    assessEvidence({
      ...facts,
      hits: [],
      text: "Quanto custa?",
      reply: "R$ 0,00.",
    }).outcome,
  ).toBe("blocked");
});

it("preserva item explicitamente gratuito e o preço cadastrado de outro serviço", async () => {
  sql.mockResolvedValue([
    {
      ...product,
      name: "Diagnóstico gratuito",
      cents: 0,
      description: "Triagem inicial.",
    },
    { ...product, id: "b", description: "Inclui suporte gratuito." },
  ]);
  const facts = await commercialFacts("empresa", agent);
  expect(facts.entries.map((row) => row.cents)).toEqual([0, 24990]);
  expect(facts.prompt).toMatch(/Diagnóstico gratuito · R\$\s*0,00/);
});

it("não carrega produtos sem autorização ou com o módulo desativado", async () => {
  expect(await agentCatalog("empresa", false)).toBe("");
  const forbidden = await commercialFacts("empresa", { ...agent, permissions: [] });
  expect(forbidden.catalog).toBe("forbidden");
  expect(commercialSnapshot(forbidden)).toBe("");
  expect(enabled).not.toHaveBeenCalled();
  enabled.mockResolvedValue(false);
  expect(await commercialFacts("empresa", agent)).toMatchObject({
    catalog: "disabled",
    prompt: "",
    entries: [],
  });
  expect(sql).not.toHaveBeenCalled();
});
