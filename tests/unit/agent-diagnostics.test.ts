import { expect, it } from "vitest";
import { diagnose, type Facts } from "@/lib/agent-diagnostics";
import { compareTeams, orderBy, score } from "@/lib/agent-ranking";
import { configSchema, empty, type Agent, type Team } from "@/lib/agent-team";
import { templates } from "@/lib/agent-catalog";

const agent: Agent = {
  ...templates[0]!.agent,
  id: "a",
  enabled: true,
  permissions: ["billing", "knowledge", "voice", "booking"],
  knowledge: "",
  policy: { department: "Norte", minScore: 80, bookingNotice: 48 },
};
const team: Team = {
  ...empty,
  enabled: true,
  agents: [agent],
  channels: { wa: "auto" },
  rules: [
    {
      id: "r",
      agent: "a",
      channel: "wa",
      from: 0,
      until: 24,
      enabled: true,
      keywords: "",
      priority: 1,
      funnel: "",
      stage: "",
    },
  ],
};
const facts: Facts = {
  provider: "",
  model: "",
  elo: false,
  move: false,
  stages: [],
  charges: false,
  asaas: false,
  voice: "off",
  transcript: false,
  accounts: [{ id: "wa", key: "wa:principal", allowed: true }],
  calendar: { ok: true, notice: 2, name: "Google Calendar", hosts: [] },
  modules: [],
  entries: 0,
  sources: [],
  critical: false,
  graded: [],
};
function find(
  title: string,
  f: Partial<Facts> = {},
  a: Agent = agent,
  t: Team = team,
) {
  const d = diagnose({ ...t, agents: [a] }, { ...facts, ...f });
  return [...d.base, ...d.agents[0]!.checks].find((c) =>
    c.title.startsWith(title),
  )!;
}
it("diferencia perfil geral, central e prova de cenários", () => {
  expect(find("Central").status).toBe("ok");
  expect(find("Perfil geral").status).toBe("review");
  expect(find("Cenários").status).toBe("review");
  expect(find("Cenários", { critical: true }).status).toBe("ok");
  expect(find("Laboratório", { graded: ["b"] }).status).toBe("review");
  expect(find("Laboratório", { graded: ["a"] }).status).toBe("ok");
  expect(
    find("Laboratório", {}, agent, { ...team, enabled: false }).status,
  ).toBe("off");
  expect(find("Laboratório", {}, { ...agent, enabled: false }).status).toBe(
    "off",
  );
});
it("distingue acesso ao conhecimento próprio, geral e filtrado", () => {
  const sources = [
    { scope: "department", target: "Sul", total: 3 },
    { scope: "agent", target: "b", total: 2 },
  ];
  expect(find("Conhecimento", { sources }).status).toBe("review");
  expect(find("Conhecimento", { entries: 7 }).detail).toContain("7 entradas");
  expect(
    find("Conhecimento", {
      sources: [...sources, { scope: "department", target: "Norte", total: 1 }],
    }).detail,
  ).toContain("1 fonte");
  expect(
    find("Conhecimento", { entries: 7 }, { ...agent, permissions: [] }).status,
  ).toBe("review");
  expect(
    find(
      "Conhecimento",
      {},
      { ...agent, permissions: [], knowledge: "Interno" },
    ).status,
  ).toBe("ok");
});
it("não autoriza voz em canal manual ou bloqueado", () => {
  expect(find("Voz", { voice: "always" }).status).toBe("ok");
  expect(find("Voz", { voice: "always", accounts: [] }).status).toBe("review");
  expect(
    find("Voz", { voice: "incoming" }, agent, {
      ...team,
      channels: { wa: "observe" },
    }).status,
  ).toBe("review");
  expect(
    find("Voz", { voice: "always" }, { ...agent, policy: { voiceMode: "off" } })
      .status,
  ).toBe("off");
  expect(find("Transcrição").status).toBe("review");
});
it("preserva limites de cobrança e agendamento e restrição de Copiloto", () => {
  expect(find("Cobranças", { asaas: true }).detail).toContain(
    "aprovação humana",
  );
  expect(find("Agenda").detail).toContain("48 h");
  expect(
    find("Agenda", { calendar: { ...facts.calendar, notice: 60 } }).detail,
  ).toContain("60 h");
  expect(
    find(
      "Cobranças",
      { asaas: true, charges: true },
      { ...agent, policy: { automatic: ["billing"] } },
    ).status,
  ).toBe("review");
  expect(
    find(
      "Cobranças",
      { asaas: true, charges: true },
      { ...agent, policy: { chargeLimit: 12000 } },
    ).status,
  ).toBe("ok");
  expect(
    find(
      "Cobranças",
      { asaas: true, charges: true },
      { ...agent, permissions: [] },
    ).status,
  ).toBe("off");
  const clinic: Agent = { ...agent, policy: { businessModules: ["clinic"] } };
  expect(find("Módulos", { modules: ["clinic"] }, clinic).status).toBe(
    "review",
  );
  expect(
    find("Módulos", { modules: ["clinic"] }, clinic, {
      ...team,
      channels: { wa: "copilot" },
    }).status,
  ).toBe("ok");
});
it("não conta agentes compartilhados nas equipes e pondera o tempo", () => {
  const a = {
    agent: "a",
    replies: 9,
    timed: 9,
    elapsed: 90,
    leads: 4,
    wins: 2,
  };
  const b = {
    agent: "b",
    replies: 1,
    timed: 1,
    elapsed: 20,
    leads: 1,
    wins: 1,
  };
  const c = { ...a, agent: "c" };
  const group = {
    id: "1",
    name: "Norte",
    goal: "",
    agents: ["a", "b", "c"],
    ruleIds: [],
    linkIds: [],
  };
  const data = compareTeams(
    {
      ...team,
      agents: ["a", "b", "c"].map((id) => ({ ...agent, id })),
      groups: [group, { ...group, id: "2", agents: ["c"] }],
    },
    [a, b, c],
  );
  expect(data.teams[0]).toMatchObject({
    replies: 10,
    seconds: 11,
    conversion: 60,
    shared: 1,
  });
  expect(data.teams[1]).toMatchObject({ seconds: null, conversion: null });
  expect(data.agents[2]?.shared).toBe(true);
  expect([score(b), score(a)].sort(orderBy("seconds"))[0]?.agent).toBe("a");
  expect([score(a), score(b)].sort(orderBy("conversion"))[0]?.agent).toBe("b");
});
it("valida os limites das metas mensais", () => {
  const goals = (seconds: number) =>
    configSchema.safeParse({
      ...team,
      agents: [
        { ...agent, policy: { goals: { wins: 0, replies: 500, seconds } } },
      ],
    });
  expect(goals(90).success).toBe(true);
  expect(goals(86401).success).toBe(false);
});

it("diferencia destino sugerido, manual e incompatível", () => {
  const a: Agent = {
    ...agent,
    permissions: ["stage"],
    policy: { automatic: ["stage"], destinations: ["b"] },
  };
  const stages = [
    { id: "a", funnel: "f", position: 0, mode: "suggest", permitted: false },
    { id: "b", funnel: "f", position: 1, mode: "suggest", permitted: true },
  ];
  expect(find("Avanço", { move: true, stages }, a).detail).toContain(
    "1 em Sugestões",
  );
  expect(
    find(
      "Avanço",
      { move: true, stages: stages.map((s) => ({ ...s, mode: "manual" })) },
      a,
    ).status,
  ).toBe("review");
  expect(find("Avanço", { move: true, stages: [] }, a).action).toBe("agent");
});
