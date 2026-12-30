import { beforeEach, expect, it, vi } from "vitest";
import {
  advanceSimulation,
  configSchema,
  route,
  type Team,
} from "@/lib/agent-team";
import { choose, handleTeam } from "@/server/ai/team-engine";
import type { EventoDespacho } from "@/server/brains/contract";

const scene = {
  text: "Gostaria de receber um orçamento",
  previous: "Atendimento",
  channel: "wa",
  hour: 12,
  date: "2026-12-15",
  stage: "",
  funnel: "",
};
const event = {
  organization: { id: "org" },
  conversation: { id: "thread" },
  dispatchId: "turn",
  messages: [{ id: "msg", text: scene.text, type: "text" }],
} as EventoDespacho;
let team: Team;
let recent: Record<string, unknown>[];
let row: Record<string, unknown>;
let paused: boolean;
let pauseReason: unknown;
let intent: string;
let prompt: Record<string, unknown> | undefined;
let options: string;
const send = vi.fn();
const pick = vi.fn();
vi.mock("@/server/ai/team-store", () => ({
  context: async () => ({ ...scene, live: true, latest: "msg" }),
  published: async () => ({ config: team, revision: 2 }),
}));
vi.mock("@/server/ai/team-actions", () => ({
  pickMember: () => pick(),
  failureReason: () => {
    throw Error("Falha no processamento");
  },
}));
vi.mock("@/server/inbox/send", () => ({ sendText: () => send() }));
vi.mock("@/server/events/bus", () => ({ publish: () => {} }));
vi.mock("@/server/ai/current-sources", () => ({
  commercialFacts: async () => ({ prompt: "", catalog: "forbidden", entries: [] }),
}));
vi.mock("@/server/ai/knowledge-search", () => ({
  searchSources: async () => [],
}));
vi.mock("@/lib/ai", () => ({
  chatJson: async (_schema: unknown, messages: { content: string }[]) => {
    const system = messages[0]!.content;
    if (system.includes("Classifique a intenção")) {
      options = system;
      return { ok: true, data: { id: intent } };
    }
    prompt = JSON.parse(messages[1]!.content);
    return {
      ok: true,
      data: { reply: "Olá", action: "none", detail: "", summary: "Resumo" },
    };
  },
}));
vi.mock("@/lib/db", async (original) => ({
  ...(await original<typeof import("@/lib/db")>()),
  getSql: () =>
    Object.assign(
      async (parts: TemplateStringsArray, ...args: unknown[]) => {
        const sql = parts.join("?");
        if (sql.startsWith("insert into agent_turn")) return [row];
        if (sql.startsWith("update agent_turn set state='cancelled'"))
          return [];
        if (sql.startsWith("select id,agent,revision")) return recent;
        if (sql.startsWith("select message_id,transcript from audio_note")) return [];
        if (sql.startsWith("select direction"))
          return [{ direction: "in", message: scene.text }];
        if (sql.startsWith("update agent_turn set agent=")) {
          Object.assign(row, {
            agent: args[0],
            reason: args[2],
            result: JSON.parse(String(args[3])),
          });
          return [];
        }
        if (sql.startsWith("select * from agent_turn")) return [row];
        if (sql.startsWith("update agent_turn set state=?")) {
          row.state = args[0];
          return [];
        }
        if (sql.startsWith("update conversation set assignee_id=")) {
          paused = true;
          pauseReason = args[1];
          return [];
        }
        throw Error(sql);
      },
      { array: (v: unknown) => v },
    ),
}));
beforeEach(() => {
  vi.clearAllMocks();
  options = intent = "";
  prompt = undefined;
  paused = false;
  pauseReason = undefined;
  recent = [
    {
      agent: "Atendimento",
      revision: 2,
      summary: "Anterior",
      id: "old",
      fresh: true,
    },
  ];
  row = {
    id: "turn",
    conversation_id: "thread",
    revision: 2,
    channel: "wa",
    stage: "",
    mode: "copilot",
    message_id: "msg",
    state: "thinking",
  };
  team = configSchema.parse({
    enabled: true,
    channels: { wa: "copilot" },
    links: [],
    agents: ["Atendimento", "Vendas"].map((id) => ({
      id,
      name: id,
      role: id,
      enabled: true,
      cost: 0,
      model: "",
      tone: "",
      knowledge: "",
      instructions: "",
      permissions: ["history"],
    })),
    rules: ["Vendas", "Atendimento"].map((agent, i) => ({
      id: i ? "geral" : "vendas",
      agent,
      priority: i ? 101 : 99,
      enabled: true,
      channel: "wa",
      stage: "",
      funnel: "",
      from: 0,
      until: 24,
      keywords: i ? "" : "orçamento",
    })),
  });
});
it("troca por regra sem vínculos e preserva contexto autorizado", async () => {
  await handleTeam(event, team, 2);
  expect(row).toMatchObject({
    agent: "Vendas",
    state: "pending",
    result: {
      routing: {
        via: "rule",
        from: "Atendimento",
        to: "Vendas",
        previousTurn: "old",
      },
    },
  });
  expect(prompt?.transferencia).toMatchObject({
    origem: "Atendimento",
    destino: "Vendas",
    resumoAnterior: "Anterior",
  });
  expect(send).not.toHaveBeenCalled();
});
it("omite histórico e transferência sem permissão", async () => {
  team.agents[1]!.permissions = [];
  await handleTeam(event, team, 2);
  expect(prompt?.mensagem).toBe(scene.text);
  for (const key of ["resumo", "transferencia", "history"])
    expect(prompt).not.toHaveProperty(key);
});
it("preserva só o perfil elegível ao mudar de revisão", async () => {
  recent = [
    {
      agent: "Vendas",
      revision: 1,
      summary: "Antigo",
      challenge: { action: "billing", code: "123" },
    },
  ];
  await handleTeam(
    { ...event, messages: [{ ...event.messages[0]!, text: "Sim" }] },
    team,
    2,
  );
  expect(row).toMatchObject({ agent: "Vendas", state: "pending" });
  expect(prompt).not.toHaveProperty("resumo");
});
it.each(["quero falar com um humano", "uma pessoa, por favor"])(
  "pausa o Copiloto por pedido humano: %s",
  async (text) => {
    intent = "human";
    await handleTeam(
      { ...event, messages: [{ ...event.messages[0]!, text }] },
      team,
      2,
    );
    expect(row.state).toBe("human");
    expect(paused).toBe(true);
    expect(pauseReason).toBe("cliente");
    expect(pick).toHaveBeenCalledOnce();
    expect(send).not.toHaveBeenCalled();
  },
);
it("não pausa o Copiloto por falta de regra", async () => {
  team.rules = [];
  await handleTeam(event, team, 2);
  expect(row.state).toBe("human");
  expect(paused).toBe(false);
});
it("preserva o agente em caso de falsa indicação de pedido humano", async () => {
  intent = "human";
  await handleTeam({
    ...event,
    messages: [{ ...event.messages[0]!, text: "Ainda não temos uma rotina para acompanhar os pedidos" }],
  }, team, 2);
  expect(row.state).toBe("pending");
  expect(paused).toBe(false);
  expect(pick).not.toHaveBeenCalled();
});
it.each([
  ["sem_destino", () => { team.rules = []; }],
  ["regra_equipe", () => { team.rules[0]!.agent = "human"; }],
  ["ciclo_agentes", () => {
    recent = ["Atendimento", "Vendas", "Atendimento"].map((agent) => ({
      agent, revision: 2, fresh: true,
    }));
  }],
] as const)("grava %s no atendimento automático sem culpar o cliente", async (reason, prepare) => {
  row.mode = team.channels.wa = "auto";
  prepare();
  await handleTeam(event, team, 2);
  expect(row.state).toBe("human");
  expect(pauseReason).toBe(reason);
  expect(pick).toHaveBeenCalledOnce();
  expect(send).not.toHaveBeenCalled();
});
it("omite opções fora do horário e ignora intenção não oferecida", async () => {
  team.rules.unshift({
    ...team.rules[0]!,
    id: "fechada",
    until: 12,
    priority: 98,
    keywords: "vip",
  });
  team.links.push({
    source: "Vendas",
    target: "Atendimento",
    keywords: "troca",
    id: "outro",
    mode: "review",
    stage: "",
  });
  intent = "link:outro";
  expect((await choose("org", team, scene)).agent?.id).toBe("Vendas");
  expect(options).toContain("rule:vendas");
  expect(options).not.toMatch(/fechada|link:outro/);
});
it("bloqueia a segunda alternância recente, sem pausar por erro no Copiloto", async () => {
  recent = ["Atendimento", "Vendas", "Atendimento"].map((agent) => ({
    agent,
    revision: 2,
    fresh: true,
  }));
  await handleTeam(event, team, 2);
  expect(row.reason).toContain("circular");
  expect(paused).toBe(false);
});
it("permite retorno quando a alternância anterior já expirou", async () => {
  recent = ["Atendimento", "Vendas", "Atendimento"].map((agent, index) => ({
    agent,
    revision: 2,
    fresh: index < 2,
  }));
  await handleTeam(event, team, 2);
  expect(row).toMatchObject({ agent: "Vendas", state: "pending" });
});
it.each(["sent", "approved", "cancelled", "rejected"] as const)(
  "laboratório respeita %s",
  (outcome) => {
    const next = advanceSimulation(
      scene,
      [],
      "Vendas",
      "Vendas",
      "Olá",
      outcome,
    );
    expect(next.history).toHaveLength(outcome === "sent" ? 2 : 1);
    expect(route(team, { ...next.scene, text: "sim" }).agent?.id).toBe(
      ["sent", "approved"].includes(outcome) ? "Vendas" : "Atendimento",
    );
  },
);

const gate = vi.hoisted(() => vi.fn());
vi.mock("@/server/autonomy/gate", () => ({ reserveAutonomy: gate, finishAutonomy: vi.fn() }));
it.each([
  ["pending", "pending"],
  ["suggested", "observed"],
  ["observed", "observed"],
  ["blocked", "manual"],
])("política central %s impede envio automático sem pausar a conversa", async (status, expected) => {
  team.channels.wa = "auto";
  row.mode = "auto";
  gate.mockResolvedValueOnce({ allowed: false, reason: "Revisão", status, ticket: null });
  await handleTeam(event, team, 2);
  expect(gate).toHaveBeenCalledWith({
    org: "org", channel: "wa", area: "service", agent: "Vendas", reference: "turn", action: "reply",
  });
  expect(row.state).toBe(expected);
  expect(send).not.toHaveBeenCalled();
  expect(paused).toBe(false);
});
