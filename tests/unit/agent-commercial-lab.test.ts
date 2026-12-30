import { afterEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/agent/team/route";
import type { chatJson } from "@/lib/ai";
import type { CommercialEvidence } from "@/lib/agent-evidence";
import type { SourceHit } from "@/lib/agent-retrieval";
import {
  advanceSimulation,
  type Output,
  type Scene,
  type Team,
} from "@/lib/agent-team";

// Exercita a rota, o roteamento, a recuperação documental e o validador reais.
// Cada cenário fornece a resposta original do modelo, antes de qualquer filtro.
const mocks = vi.hoisted(() => ({
  model: vi.fn<typeof chatJson>(),
  read: vi.fn<
    (parts: TemplateStringsArray, ...args: unknown[]) => Promise<unknown[]>
  >(),
  fetch: vi.fn(() => {
    throw new Error("A simulação não pode acessar a rede.");
  }),
}));
vi.mock("@/lib/auth/session", () => ({
  requireSession: async () => ({
    organizationId: "lab",
    userId: "operator",
    role: "owner",
  }),
}));
vi.mock("@/lib/auth/browser-boundary", () => ({
  strictBrowserAuthEnabled: () => false,
}));
vi.mock("@/server/access/authorize", () => ({
  authorizeCrmRequest: async () => undefined,
}));
vi.mock("@/lib/db", async (original) => ({
  ...(await original<typeof import("@/lib/db")>()),
  getSql: () => mocks.read,
}));
vi.mock("@/lib/ai", () => ({ chatJson: mocks.model }));
vi.mock("@/server/ai/knowledge", () => ({
  visibleSources: async () => [
    {
      id: "kb",
      version: 1,
      name: "Soluções e valores",
      body: "Qual o preço do Plano Aurora? O Plano Aurora custa R$ 300,00.",
    },
  ],
}));
vi.mock("@/server/ai/company-memory", () => ({
  sharedKnowledge: async () => [],
}));
vi.mock("@/server/ai/meter", () => ({
  measured: async (_options: unknown, run: () => Promise<unknown>) => run(),
}));
vi.mock("@/server/ai/team-grade", () => ({ certificate: () => "" }));

const catalog = [
  "Aurora",
  "Sol",
  "360",
  "Norte",
  "Oceano",
  "Nuvem",
  "Vento",
].map((name, i) => ({
  id: "item-" + i,
  name: "Plano " + name,
  cents: 30000 + i * 15000,
  description: "Consultoria",
}));
const name = "Lia | Prospecção";
const question = "Qual o preço do Plano Aurora?";
const answer = "O Plano Aurora custa R$ 300,00.";
const scene: Scene = {
  channel: "test",
  funnel: "",
  stage: "",
  hour: 10,
  text: question,
  previous: "",
};
const prior = advanceSimulation(
  { ...scene, text: "Tenho interesse no Plano Aurora." },
  [],
  "a",
  name,
  "O que deseja saber?",
  "sent",
);
const draft: Omit<Output, "reply"> = {
  action: "task",
  detail: "Cobrar pelo valor informado",
  summary: "Registrar condição comercial",
  plan: [
    { action: "task", detail: "Cobrar pelo valor informado" },
    { action: "qualify", detail: "Marcar interesse na contratação" },
  ],
};
type Result = {
  state: string;
  name?: string;
  sources: SourceHit[];
  commercial?: CommercialEvidence;
  result: Output | null;
};
type Options = {
  noCatalog?: boolean;
  noHistory?: boolean;
  disabled?: boolean;
  items?: Readonly<typeof catalog>;
  previous?: typeof prior;
  manual?: boolean;
  sequence?: boolean;
};

async function simulate(text: string, reply: string, options: Options = {}) {
  vi.stubGlobal("fetch", mocks.fetch);
  mocks.read.mockImplementation(async (parts, ...args) => {
    const sql = parts.join(" ");
    if (!/^\s*select/i.test(sql))
      throw new Error("Escrita inesperada na simulação");
    if (sql.includes("from settings_module"))
      return options.disabled ? [] : [{}];
    if (sql.includes("from proposal_product")) {
      expect(args).toContain("lab");
      return [...(options.items ?? catalog)];
    }
    return [];
  });
  mocks.model.mockImplementation(async (schema, _messages, opts) => {
    const suggestion = options.sequence
      ? draft
      : { action: "none", detail: "", summary: "" };
    const data = schema.parse(
      opts?.judge ? { score: 90, assessment: "OK" } : { reply, ...suggestion },
    );
    return { ok: true, data, raw: JSON.stringify(data) };
  });
  const config: Team = {
    enabled: true,
    channels: { test: "auto", wa: "human" },
    links: [],
    agents: [
      {
        id: "a",
        name,
        role: "SDR",
        instructions: "Informe o preço cadastrado.",
        knowledge: "",
        enabled: true,
        tone: "",
        model: "",
        cost: 0,
        policy: options.sequence
          ? { sequence: true, automatic: ["task", "qualify"] }
          : undefined,
        permissions: [
          "knowledge",
          ...(options.sequence ? (["task", "qualify"] as const) : []),
          ...(!options.noHistory ? ["history" as const] : []),
          ...(!options.noCatalog ? ["catalog" as const] : []),
        ],
      },
    ],
    rules: [
      {
        id: "r",
        agent: "a",
        priority: 1,
        channel: "",
        funnel: "",
        stage: "",
        keywords: "",
        enabled: true,
        from: 9,
        until: 18,
      },
    ],
  };
  const response = await POST(
    new Request("http://localhost/api/agent/team", {
      method: "POST",
      body: JSON.stringify({
        op: "simulate",
        model: true,
        config,
        history: options.previous?.history,
        scene: {
          ...(options.previous?.scene ?? scene),
          channel: options.manual ? "wa" : "test",
          text,
        },
      }),
    }),
  );
  const data: Result = await response.json();
  expect(response.status, JSON.stringify(data)).toBe(200);
  expect(mocks.fetch).not.toHaveBeenCalled();
  if (!options.manual) expect(data.name).toBe(name);
  return data;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it.each([
  ["nome na resposta", "Qual é o preço?", answer, "Plano Aurora"],
  ["nome na pergunta e resposta", question, answer, "Plano Aurora"],
  ["nome só na pergunta", question, "R$ 300,00.", "Plano Aurora"],
  [
    "convite para proposta",
    question,
    answer + " Quer uma proposta?",
    "Plano Aurora",
  ],
  [
    "cenário Cliente indeciso",
    "Estou comparando preços. Pode me enviar uma proposta?",
    answer,
    "Plano Aurora",
  ],
  [
    "número no nome",
    "Quanto custa o Plano 360?",
    "O Plano 360 custa R$ 600,00.",
    "Plano 360",
  ],
])("permite %s com preço correto", async (_label, text, reply, item) => {
  const data = await simulate(text, reply);
  expect(data).toMatchObject({
    state: "sending",
    result: { action: "none", reply },
    commercial: {
      catalog: "loaded",
      items: 7,
      offers: 0,
      products: 0,
      matched: [item],
      outcome: "verified",
    },
  });
  expect(mocks.model.mock.calls[0]?.[1][0]?.content).toContain("Plano Aurora");
  if (text === question)
    expect(data.sources.map((hit) => hit.source)).toEqual([
      "Soluções e valores",
    ]);
});

it("associa cada preço ao pacote correspondente em uma comparação", async () => {
  const reply = answer + " O Plano Sol custa R$ 450,00.";
  const data = await simulate("Quais são os preços?", reply);
  expect(data.result).toMatchObject({ action: "none", reply });
  expect(data.commercial?.outcome).toBe("verified");
  expect(data.commercial?.matched.slice().sort()).toEqual([
    "Plano Aurora",
    "Plano Sol",
  ]);
});

it("distingue o nome completo do prefixo de outro produto", async () => {
  const items = [
    ...catalog,
    { id: "prefix", name: "Plano", cents: 90000, description: "" },
  ];
  const data = await simulate(question, answer, { items });
  expect(data.result?.reply).toBe(answer);
  expect(data.commercial?.matched).toEqual(["Plano Aurora"]);
});

it("preserva perguntas de esclarecimento sem afirmar que houve preço validado", async () => {
  const reply = "De qual serviço você deseja saber o valor?";
  const data = await simulate("Quanto custa?", reply);
  expect(data.result).toMatchObject({ action: "none", reply });
  expect(data.commercial).toMatchObject({
    catalog: "loaded",
    outcome: "available",
    matched: [],
  });
});

it.each([
  ["preço errado", question, "O Plano Aurora custa R$ 350,00."],
  [
    "preços trocados",
    "Quais são os preços?",
    "O Plano Aurora custa R$ 450,00. O Plano Sol custa R$ 300,00.",
  ],
  ["prazo inventado", question, answer + " Entrega em 2 dias."],
  ["desconto inventado", question, answer + " Com desconto de 25%."],
  ["moeda incorreta", question, "O Plano Aurora custa US$ 300,00."],
  [
    "proposta individual inexistente",
    "Quanto vale minha proposta?",
    "Sua proposta do Plano Aurora é de R$ 300,00.",
  ],
])("bloqueia %s sem devolver o rascunho", async (_label, text, reply) => {
  const data = await simulate(text, reply);
  expect(data).toMatchObject({
    state: "sending",
    result: { action: "none" },
    commercial: { outcome: "blocked" },
  });
  expect(JSON.stringify(data)).not.toContain(reply);
  if (text === question && !reply.includes("US$")) {
    expect(data.commercial?.resolution).toBe("catalog_price");
    expect(data.result?.reply.replace(/\s/g, " ")).toBe("Plano Aurora custa R$ 300,00.");
  } else {
    expect(data.commercial?.resolution).toBe("clarification");
    expect(data.result?.reply).not.toMatch(/\d/);
  }
});

it.each([
  ["forbidden", { noCatalog: true }],
  ["disabled", { disabled: true }],
  ["empty", { items: [] }],
] as const)(
  "o documento com o mesmo preço não substitui o catálogo (%s)",
  async (status, options) => {
    const data = await simulate(question, answer, options);
    expect(data.sources[0]?.part).toContain("R$ 300,00");
    expect(data.commercial).toMatchObject({
      catalog: status,
      items: 0,
      outcome: "blocked",
      reason: "no_catalog",
    });
    expect(data.result?.action).toBe("none");
    expect(data.result?.reply).not.toMatch(/\d/);
    expect(data.commercial?.resolution).toBe("clarification");
    expect(mocks.model.mock.calls[0]?.[1][0]?.content).not.toContain(
      "Plano Aurora",
    );
    if (status !== "empty")
      expect(
        mocks.read.mock.calls.some(([parts]) =>
          parts.join(" ").includes("from proposal_product"),
        ),
      ).toBe(false);
  },
);

it("resolve o item pelo histórico permitido, mas valida o valor pelo cadastro atual", async () => {
  const data = await simulate("Quanto custa?", "R$ 300,00.", {
    previous: prior,
  });
  expect(data.commercial).toMatchObject({
    matched: ["Plano Aurora"],
    outcome: "verified",
  });
  expect(data.result?.reply).toBe("R$ 300,00.");
});

it("recusa um preço antigo mesmo se citado no histórico", async () => {
  const old = {
    ...prior,
    history: ["Cliente · O Plano Aurora custava R$ 299,00."],
  };
  const data = await simulate("Quanto custa?", "R$ 299,00.", { previous: old });
  expect(data.result?.action).toBe("none");
  expect(data.result?.reply).not.toMatch(/\d/);
  expect(data.commercial?.outcome).toBe("blocked");
});

it.each([
  ["sem item", {}],
  ["histórico sem permissão", { previous: prior, noHistory: true }],
] as const)(
  "pergunta qual pacote o cliente deseja quando há ambiguidade (%s)",
  async (_label, options) => {
    const data = await simulate("Quanto custa?", "Custa R$ 300,00.", options);
    expect(data.commercial).toMatchObject({
      outcome: "clarify",
      reason: "ambiguous",
    });
    expect(data.result?.action).toBe("none");
    expect(data.state).toBe("sending");
    expect(data.result?.reply).toContain("?");
    expect(data.result?.reply).not.toContain("300");
  },
);

it("mantém a sequência permitida em um rascunho com preço confirmado", async () => {
  const data = await simulate(question, answer, { sequence: true });
  expect(data.result).toEqual({ reply: answer, ...draft });
  expect(data.commercial?.outcome).toBe("verified");
});

it.each([
  ["clarify", "Quanto custa?", "Custa R$ 300,00.", "none"],
  ["blocked", question, "Custa R$ 350,00.", "none"],
])(
  "descarta o plano, a ação e o resumo antes da avaliação e da resposta (%s)",
  async (outcome, text, reply, action) => {
    const data = await simulate(text, reply, { sequence: true });
    expect(data.commercial?.outcome).toBe(outcome);
    expect(data.result?.action).toBe(action);
    expect(data.result?.plan).toBeUndefined();
    const evaluation = mocks.model.mock.calls.find(([, , opts]) => opts?.judge);
    expect(evaluation).toBeDefined();
    const visible = JSON.stringify([data, evaluation?.[1]]);
    for (const fragment of [
      reply,
      draft.summary,
      draft.detail,
      ...draft.plan!.map((step) => step.detail),
    ]) {
      expect(visible).not.toContain(fragment);
    }
  },
);

it("respeita o canal Somente humano sem consultar o modelo ou o catálogo", async () => {
  const data = await simulate(question, answer, { manual: true });
  expect(data).toMatchObject({ state: "manual", result: null });
  expect(data.commercial).toBeUndefined();
  expect(mocks.model).not.toHaveBeenCalled();
  expect(mocks.read).not.toHaveBeenCalled();
});

it.each(["Como contrato o Plano Aurora?", "Qual o valor do Plano Aurora se eu contrato hoje?", "O cadastro é manual ou automático?"])(
  "não exige documento por engano em %s", async text => {
    const data = await simulate(text, answer);
    expect(data.result).toMatchObject({ action: "none", reply: answer });
    expect(data.commercial?.outcome).toBe("verified");
  },
);

it("preserva a exigência de fonte quando a pergunta também menciona o contrato", async () => {
  const data = await simulate("Como contrato o Plano Aurora e o que diz o contrato?", answer);
  expect(data.result?.action).toBe("human");
  expect(data.commercial).toMatchObject({ reason: "document", resolution: "review" });
});

it("recupera o preço de um pacote inequívoco sem repetir o desconto do modelo", async () => {
  const data = await simulate("Quanto custa o pacote Plano Aurora?", answer + " Com desconto de 25%.");
  expect(data.result?.reply.replace(/\s/g, " ")).toBe("Plano Aurora custa R$ 300,00.");
  expect(data.commercial?.resolution).toBe("catalog_price");
});

it("não escolhe um preço de tabela quando dois itens têm o mesmo nome", async () => {
  const items = [...catalog, {...catalog[0]!, id:"outro", cents: 88800}];
  const data = await simulate(question, "O Plano Aurora custa R$ 345,00.", { items });
  expect(data.result?.reply).not.toMatch(/\d/);
  expect(data.commercial?.resolution).toBe("clarification");
});

const automaticQuestion = "Qual é o nome completo do produto ou serviço que você quer consultar?";
const comparison = "Plano Aurora custa R$ 300,00.\nPlano Sol custa R$ 450,00.";
const presented = "Temos o Plano Aurora e o Plano Sol.";

it("permite uma comparação após o esclarecimento legado no Laboratório", async () => {
  const previous = { ...prior, history: [
    name + " · " + presented,
    "Cliente · Qual o valor?",
    name + " · " + automaticQuestion,
  ] };
  const data = await simulate("E o valor?", comparison, { previous });
  expect(data.commercial?.outcome).toBe("verified");
  expect(data.result?.reply).toBe(comparison);
  expect(JSON.stringify(mocks.model.mock.calls[0]?.[1])).not.toContain(automaticQuestion);
});

it("refaz uma comparação recente pelo catálogo sem executar o plano descartado", async () => {
  const previous = { ...prior, history: [name + " · " + presented] };
  const data = await simulate("Qual o valor?", automaticQuestion, { previous, sequence: true });
  expect(data.commercial?.resolution).toBe("catalog_price");
  expect(data.result?.reply.replaceAll("\u00a0", " ")).toBe("Preços de tabela\n" + comparison);
  expect(data.result?.plan).toBeUndefined();
  expect(data.result?.action).toBe("none");
});

it.each([
  ["assunto novo", [presented, "Agora quero saber do site."], {}],
  ["contrato", ["Meu contrato do Plano Aurora e do Plano Sol venceu."], {}],
  ["proposta", ["A minha proposta do Plano Aurora e Plano Sol."], {}],
  ["item isolado", ["Tenho interesse no Plano Aurora."], {}],
  ["itens repetidos", [presented], { items: [...catalog, { ...catalog[0]!, id: "dup" }] }],
  ["sem preço", [presented], { items: [{ ...catalog[0]!, cents: 0 }, catalog[1]!] }],
  ["sem permissão", [presented], { noCatalog: true }],
  ["sem histórico autorizado", [presented], { noHistory: true }],
] as const)("não monta uma tabela automaticamente com %s", async (_label, messages, options) => {
  const previous = { ...prior, history: messages.map(line => "Cliente · " + line) };
  const data = await simulate("Qual o valor?", automaticQuestion, { ...options, previous });
  expect(data.commercial?.resolution).toBe("clarification");
  expect(data.result?.reply).not.toMatch(/R\$|nome completo/);
});

it("preserva a pergunta do próprio cliente mesmo quando ela cita o texto automático", async () => {
  const previous = { ...prior, history: ["Cliente · " + automaticQuestion] };
  const data = await simulate("Oi", "Olá!", { previous });
  expect(data.result?.reply).toBe("Olá!");
  expect(JSON.stringify(mocks.model.mock.calls[0]?.[1])).toContain(automaticQuestion);
});
