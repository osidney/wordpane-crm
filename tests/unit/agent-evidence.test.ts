import { expect, it, vi } from "vitest";
import { cited, unsupported } from "@/lib/agent-evidence";
import { authorizedHits, commercialFacts } from "@/server/ai/current-sources";
import type { SourceHit } from "@/lib/agent-retrieval";
import type { Agent } from "@/lib/agent-team";
const db = vi.hoisted(() =>
  vi.fn(async () => [
    {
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
  agentCatalog: async () => "- CRM · R$ 120,00",
}));
vi.mock("@/server/ai/knowledge", () => ({
  visibleSources: async () => [{ id: "kb", version: 2 }],
}));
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
  expect(unsupported("Segundo o manual?", answer, [hit], "")).toBe(false);
  expect(unsupported("Segundo o manual?", answer, [], "")).toBe(true);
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
  expect(await commercialFacts("org", { ...a, permissions: [] }, "id")).toBe(
    "",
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
