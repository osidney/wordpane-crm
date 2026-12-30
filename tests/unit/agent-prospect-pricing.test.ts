import { expect, it, vi } from "vitest";
import type { CommercialEvidence } from "@/lib/agent-evidence";
import type { Decision } from "@/lib/agent-team";
import { generate } from "@/server/ai/team-engine";

const mocks = vi.hoisted(() => ({
  sql: Object.assign(vi.fn(), { array: (ids: string[]) => ids }),
  model: vi.fn(),
}));
vi.mock("@/lib/db", async (original) => ({
  ...(await original<typeof import("@/lib/db")>()),
  getSql: () => mocks.sql,
}));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64") }),
}));
vi.mock("@/lib/ai", () => ({ chatJson: mocks.model }));
vi.mock("@/server/ai/knowledge-search", () => ({
  searchSources: async () => [],
}));
vi.mock("@/server/ai/goal-guidance", () => ({ goalGuidance: async () => "" }));
vi.mock("@/server/proposals/access", () => ({
  proposalsEnabled: async () => true,
}));
vi.mock("@/server/shop-orders/ai", () => ({
  suggestedProducts: async () => [],
  productFacts: () => "",
  shopChoice: () => null,
}));

const decision: Decision = {
  agent: {
    id: "a",
    name: "Lia",
    enabled: true,
    role: "SDR",
    tone: "",
    model: "",
    instructions: "Informe os preços cadastrados.",
    knowledge: "",
    cost: 0,
    permissions: ["history", "catalog"],
  },
  mode: "auto",
  link: undefined,
  reason: "Prospecção",
};
const question = "Qual o valor?";
const prices = "Pacote Aurora custa R$ 300,00.\nPacote Sol custa R$ 450,00.";
const outreach =
  "Conheça nossos serviços, Pacote Aurora e Pacote Sol. Quer saber mais?";
const fallback =
  "Qual é o nome completo do produto ou serviço que você quer consultar?";

const stuck = [
  { direction: "in", message: question },
  { direction: "out", message: fallback },
];

function conversation(prior: typeof stuck = [], opening = outreach) {
  const history = [{ direction: "out", message: opening }, ...prior];
  return async (text: string, reply: string, channel: "wa" | "test" = "wa") => {
    if (channel === "wa") history.push({ direction: "in", message: text });
    mocks.sql.mockImplementation(async (parts: TemplateStringsArray, ...params: unknown[]) => {
      const sql = parts.join(" ");
      if (sql.includes("from proposal_product"))
        return [
          { id: "1", name: "Pacote Aurora", cents: 30000, description: "" },
          { id: "2", name: "Pacote Sol", cents: 45000, description: "" },
        ];
      // A entrada já foi persistida, mas é excluída da consulta neste turno.
      if (sql.includes("from message")) {
        expect(params).toContainEqual([String(history.length)]);
        return history.slice(0, -1).reverse();
      }
      if (sql.includes("set audit_sources")) return [];
      throw new Error("Consulta inesperada: " + sql);
    });
    mocks.model.mockClear().mockResolvedValue({
      ok: true,
      data: { action: "none", reply, detail: "", summary: "" },
    });
    const live = channel === "wa";
    let evidence: CommercialEvidence | undefined;
    const result = await generate(
      "org",
      decision,
      text,
      live
        ? { id: "thread", turn: String(history.length), inputIds: [String(history.length)], ficha: {} }
        : undefined,
      undefined,
      live ? undefined : [],
      undefined,
      undefined,
      channel,
      live ? undefined : "lab:test",
      undefined,
      undefined,
      undefined,
      (report) => {
        evidence = report;
      },
    );
    expect(mocks.model).toHaveBeenCalledOnce();
    expect(result?.action).toBe("none");
    if (live && result)
      history.push({ direction: "out", message: result.reply });
    const prompt = JSON.parse(mocks.model.mock.calls[0]![1][1].content);
    return { reply: result?.reply, evidence, prompt };
  };
}

it("confere os dois pacotes no WhatsApp como no Laboratório após a abordagem de prospecção", async () => {
  const send = conversation();
  const lab = await send(question, prices, "test");
  expect(lab.reply).toBe(prices);
  const live = await send(question, prices);
  expect(live.prompt.history).toEqual([{ direction: "out", message: outreach }]);
  expect(live.prompt.mensagem).toBe(question);
  expect(live.reply).toBe(lab.reply);
  expect(live.evidence).toMatchObject({
    outcome: "verified",
    matched: ["Pacote Aurora", "Pacote Sol"],
  });
});

it("sai do esclarecimento anterior, aceita a comparação e acompanha a mudança de assunto", async () => {
  const send = conversation(stuck);
  const retry = await send("E o valor?", prices);
  expect(retry.prompt.history).toContainEqual({
    direction: "out",
    message: outreach,
  });
  expect(JSON.stringify(retry.prompt)).not.toContain(fallback);
  expect(retry.reply).toBe(prices);
  const answer = "Atendemos pelo WhatsApp. Como posso ajudar?";
  expect((await send("Como funciona o atendimento?", answer)).reply).toBe(
    answer,
  );
});

it("não usa a comparação nem o histórico para validar preço inventado", async () => {
  const send = conversation();
  const invalid = await send(question, prices.replace("450", "999"));
  expect(invalid.reply).not.toContain("999");
  expect(["blocked", "clarify"]).toContain(invalid.evidence?.outcome);
  const next = await send(
    "Qual o valor do Pacote Sol?",
    "Pacote Sol custa R$ 450,00.",
  );
  expect(next.reply).toBe("Pacote Sol custa R$ 450,00.");
  expect(next.evidence?.outcome).toBe("verified");
});

it.each([
  [question, fallback],
  ["Como funciona o atendimento?", fallback],
  ["Como funciona o atendimento?", "Custa R$ 300,00."],
])(
  "evita repetir a pergunta automática em '%s' com o rascunho '%s'",
  async (text, draft) => {
    const send = conversation(stuck);
    const turn = await send(text, draft);
    expect(turn.reply?.trim()).toBeTruthy();
    expect(turn.reply).not.toContain(fallback);
    if (text !== question) expect(turn.reply).not.toContain("300");
    const answer = "Podemos conversar sobre o seu objetivo.";
    expect((await send("Pode me explicar melhor?", answer)).reply).toBe(answer);
  },
);

it("não repete uma nova pergunta automática copiada pelo modelo", async () => {
  const send = conversation(stuck);
  const first = await send("Como funciona o atendimento?", fallback);
  const next = await send("Pode me explicar melhor?", first.reply!);
  expect(next.reply).not.toBe(first.reply);
  expect(next.reply).not.toMatch(/produto|pacote|valor|R\$/);
});

it("permite que o cliente escolha o pacote pelo nome depois de pedir preços", async () => {
  const send = conversation(stuck);
  const chosen = await send("Qual o valor do Pacote Sol?", fallback);
  expect(chosen.reply?.replaceAll("\u00a0", " ")).toBe("Pacote Sol custa R$ 450,00.");
  expect(chosen.evidence?.resolution).toBe("catalog_price");
});

const hesitant = "Depende.. qual o valor?";
const pitch = "Nosso CRM organiza os pedidos de orçamento e ajuda nas respostas. " +
  "Topa um bate-papo online de 30 min para conhecer a solução?";

it.each([
  ["Pacote Aurora custa R$ 300,00. Na reunião de 30 minutos te mostramos tudo.", "condition"],
  ["Pacote Aurora custa R$ 300,00. A conversa é gratuita.", "price"],
  ["Qual condição você gostaria de confirmar?", "ambiguous"],
])("esclarece o preço após o convite sem prometer gratuidade (%s)", async (draft, reason) => {
  const send = conversation([], pitch);
  const result = await send(hesitant, draft);
  expect(result.evidence).toMatchObject({ reason, resolution: "clarification" });
  expect(result.reply).toBe("Você quer saber o preço da solução ou se a conversa tem custo?");
});

it("usa o preço atual do único pacote apresentado pelo agente sem repetir condições indevidas", async () => {
  const send = conversation([{ direction: "out", message: "Conheça o Pacote Aurora." }]);
  const result = await send(hesitant, "Pacote Aurora custa R$ 300 com desconto de 20%.");
  expect(result.evidence).toMatchObject({ outcome: "blocked", reason: "condition", resolution: "catalog_price" });
  expect(result.reply?.replaceAll("\u00a0", " ")).toBe("Pacote Aurora custa R$ 300,00.");
});

it("não resgata um pacote após mudança de assunto nem repete a pergunta sobre condições", async () => {
  const send = conversation([{ direction: "in", message: "Agora quero conhecer o suporte." }]);
  const result = await send(hesitant, "Pacote Aurora custa R$ 300 com desconto de 20%.\nPacote Sol custa R$ 450.");
  expect(result.evidence?.resolution).toBe("clarification");
  expect(result.reply).toBe("De qual produto ou serviço você quer saber o preço?");
});

it.each([
  ["Não trabalhamos mais com o Pacote Aurora.", hesitant],
  ["O Pacote Aurora está indisponível.", hesitant],
  ["Temos o Pacote Aurora ou o Pacote Ouro.", hesitant],
  ["Conheça o Pacote Aurora.", "Qual o valor dos dois?"],
])("evita escolher uma oferta sem confirmação após '%s'", async (opening, question) => {
  const result = await conversation([], opening)(question, "Pacote Aurora custa R$ 999.");
  expect(result.evidence?.resolution).toBe("clarification");
  expect(result.reply).not.toMatch(/R\$|\d/);
});
