import { expect, it, vi } from "vitest";
import {
  cited,
  assessEvidence,
  type CommercialItem,
} from "@/lib/agent-evidence";
import { authorizedHits, commercialFacts } from "@/server/ai/current-sources";
import type { SourceHit } from "@/lib/agent-retrieval";
import type { Agent } from "@/lib/agent-team";
vi.mock("@/server/commerce/ai", () => ({ portalOffers: async () => "" }));
const db = vi.hoisted(() =>
  vi.fn(async () => [
    {
      id: "proposal",
      title: "CRM",
      total_cents: 8900,
      validity: "20/12/2026",
      terms: "5 dias",
    },
  ]),
);
vi.mock("@/lib/db", async (original) => ({
  ...(await original<typeof import("@/lib/db")>()),
  getSql: () => db,
}));
vi.mock("@/server/proposals/access", () => ({
  proposalsEnabled: async () => true,
}));
vi.mock("@/server/bot/catalog", () => ({
  loadAgentCatalog: async () => ({
    prompt: "- CRM · R$ 120,00",
    products: [{ id: "crm", name: "CRM", cents: 12000, description: "" }],
  }),
}));
vi.mock("@/server/ai/knowledge", () => ({
  visibleSources: async () => [{ id: "kb", version: 2 }],
}));
const empty = { catalog: "empty" as const, entries: [] };
function unsupported(
  text: string,
  reply: string,
  hits: SourceHit[],
  facts: Pick<
    Awaited<ReturnType<typeof commercialFacts>>,
    "catalog" | "entries"
  >,
) {
  const { outcome } = assessEvidence({ text, reply, hits, ...facts });
  return outcome === "blocked" || outcome === "clarify";
}
const hit = {
  part: "A troca exige nota fiscal.",
  id: "kb",
  version: 2,
} as SourceHit;
const a = { permissions: ["catalog", "offer"] } as Agent;
it("distingue uma citação literal de uma paráfrase", () => {
  const answer = "Segundo o manual, “A troca exige nota fiscal.”";
  expect(cited(hit.part, answer)).toBe(true);
  expect(cited(hit.part, "A troca exige nota fiscal.")).toBe(false);
  expect(unsupported("Segundo o manual?", answer, [hit], empty)).toBe(false);
  expect(unsupported("Segundo o manual?", answer, [], empty)).toBe(true);
});
it("remove trechos revogados, antigos e sem identificador", async () => {
  expect(
    await authorizedHits("org", a, [
      hit,
      { ...hit, id: "other" },
      { ...hit, version: 1 },
      { ...hit, id: "" },
    ]),
  ).toEqual([hit]);
});
it("exige preço atual e restringe propostas à conversa autorizada", async () => {
  const facts = await commercialFacts("org", a);
  expect(unsupported("Quanto custa?", "R$ 89,00", [], facts)).toBe(true);
  expect(unsupported("Quanto custa?", "R$ 120,00", [], facts)).toBe(false);
  expect(await commercialFacts("org", { ...a, permissions: [] }, "id")).toEqual(
    { ...empty, catalog: "forbidden", prompt: "" },
  );
  expect(db).not.toHaveBeenCalled();
  const offers = await commercialFacts("org", a, "id");
  expect(db).toHaveBeenCalledTimes(1);
  expect(
    unsupported("Qual a proposta?", "R$ 89,00 em 5 dias", [], offers),
  ).toBe(false);
  expect(
    unsupported("Qual a proposta?", "R$ 89,00 em 2 dias", [], offers),
  ).toBe(true);
});

const model = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai", () => ({ chatJson: model }));
it("recupera o trecho no Laboratório e encaminha respostas sem respaldo para revisão", async () => {
  const { generate } = await import("@/server/ai/team-engine");
  const decision = {
    agent: {
      ...a,
      policy: {
        documents: [{ name: "Manual", body: "A troca exige nota fiscal." }],
      },
    },
  } as unknown as import("@/lib/agent-team").Decision;
  const run = async (reply: string) => {
    model.mockResolvedValueOnce({
      ok: true,
      data: { reply, summary: "", detail: "", action: "none" },
    });
    const received = vi.fn();
    const result = await generate(
      "org",
      decision,
      "O que diz o manual sobre troca?",
      undefined,
      undefined,
      [],
      undefined,
      received,
    );
    expect(received).toHaveBeenCalledWith([
      expect.objectContaining({ source: "Manual", version: 1 }),
    ]);
    return result?.action;
  };
  expect(await run("“A troca exige nota fiscal.”")).toBe("none");
  expect(await run("Qualquer troca é permitida.")).toBe("human");
  expect(await run("“A troca exige nota fiscal.” Custa R$ 89,00.")).toBe(
    "human",
  );
});

it("vincula preço e prazo ao mesmo produto, inclusive sem símbolo monetário", () => {
  const entries: CommercialItem[] = [
    {
      kind: "catalog",
      id: "b",
      name: "Plano Básico",
      cents: 10000,
      terms: "entrega em 7 dias",
    },
    {
      kind: "catalog",
      id: "p",
      name: "Plano Pro",
      cents: 30000,
      terms: "entrega em 2 dias",
    },
  ];
  const facts = { catalog: "loaded" as const, entries };
  const blocked = (answer: string) =>
    unsupported("Qual o preço do plano basico?", answer, [], facts);
  for (const answer of [
    "Custa R$ 300,00.",
    "O Plano Básico tem entrega em 2 dias.",
    "Custa 999 por mês.",
    "Plano Pro por R$ 300",
    "Custa US$ 300",
  ])
    expect(blocked(answer)).toBe(true);
  for (const answer of [
    "Custa R$ 100.",
    "Plano Básico por R$ 100,00 em 7 dias.",
  ])
    expect(blocked(answer)).toBe(false);
  expect(unsupported("Qual o preço?", "R$ 100", [], facts)).toBe(true);
});

it("distingue formato, permissões e indisponibilidade sem expor a resposta bruta", async () => {
  const { generate } = await import("@/server/ai/team-engine");
  const decision = {
    agent: { ...a, permissions: [] },
  } as unknown as import("@/lib/agent-team").Decision;
  const rejected = vi.fn();
  const run = () =>
    generate(
      "org",
      decision,
      "Olá",
      undefined,
      undefined,
      [],
      undefined,
      undefined,
      "test",
      "lab:teste",
      rejected,
    );
  model.mockResolvedValueOnce({
    ok: false,
    failure: { kind: "format" },
    detail: "texto privado",
  });
  expect(await run()).toBeNull();
  expect(rejected).toHaveBeenLastCalledWith(expect.stringContaining("JSON"));
  model.mockResolvedValueOnce({
    ok: true,
    data: { reply: "Olá", action: "task", summary: "", detail: "Ligar" },
  });
  expect(await run()).toBeNull();
  expect(rejected).toHaveBeenLastCalledWith(
    expect.stringContaining("permissão"),
  );
  model.mockResolvedValueOnce({
    ok: false,
    failure: { kind: "http", status: 429 },
  });
  expect(await run()).toBeNull();
  expect(rejected).toHaveBeenLastCalledWith(expect.stringContaining("429"));
  expect(JSON.stringify(rejected.mock.calls)).not.toContain("texto privado");
});

it("esclarece o agendamento sem transferir por menção e mantém impedimentos reais", async () => {
  const { generate } = await import("@/server/ai/team-engine");
  const decision = {
    agent: { ...a, permissions: [] },
  } as unknown as import("@/lib/agent-team").Decision;
  const run = (detail: string) => {
    model.mockResolvedValueOnce({
      ok: true,
      data: { reply: "Vou transferir.", action: "human", summary: "", detail },
    });
    return generate("org", decision, "Quero agendar com um atendente humano");
  };
  expect(await run("Encaminhar")).toMatchObject({
    action: "none",
    reply: expect.stringContaining("agendar"),
  });
  expect(await run("Impedimento: o cliente solicitou atendimento humano")).toMatchObject({
    action: "none", clarifiedHandoff: true,
  });
  model.mockResolvedValueOnce({
    ok: true,
    data: { action: "human", detail: "Impedimento: cliente pediu atendimento humano", reply: "Encaminhando", summary: "" },
  });
  expect(await generate("org", decision, "Ainda não temos uma rotina para acompanhar os pedidos")).toMatchObject({
    action: "none", clarifiedHandoff: true, reply: expect.stringContaining("?"),
  });
  expect(
    await run("Impedimento: conflito de reservas que exige intervenção"),
  ).toMatchObject({ action: "human" });
});
