import { it, expect, vi, beforeEach } from "vitest";
import { chooseSpecialist } from "@/server/followup/specialist";
import { configSchema } from "@/lib/agent-team";
import { followupInput } from "@/lib/followup";
const mocks = vi.hoisted(() => ({
  published: vi.fn(),
  context: vi.fn(),
  sql: vi.fn(),
  ai: vi.fn(),
}));
vi.mock("@/server/ai/team-store", () => ({
  published: mocks.published,
  context: mocks.context,
}));
vi.mock("@/lib/db", () => ({ getSql: () => mocks.sql }));
vi.mock("@/server/ai/settings", () => ({ vistaAjustesIa: mocks.ai }));
const approval = {
  revision: 2,
  agent: "lia",
  stage: "novo",
  anchor: "id",
  authorized: true,
} as const;
const make = () =>
  configSchema.parse({
    enabled: true,
    channels: { "wa:a": "auto" },
    links: [],
    agents: [
      {
        id: "lia",
        name: "Lia",
        role: "Vendas",
        enabled: true,
        cost: 0,
        tone: "",
        knowledge: "",
        model: "",
        instructions: "",
        permissions: ["history", "followup"],
        policy: { automatic: ["followup"] },
      },
    ],
    rules: [
      {
        id: "r",
        enabled: true,
        agent: "lia",
        channel: "wa:a",
        stage: "novo",
        priority: 1,
        from: 9,
        until: 18,
        keywords: "",
        funnel: "",
      },
    ],
  });
beforeEach(() => {
  mocks.context.mockResolvedValue({
    channel: "wa:a",
    live: true,
    stage: "novo",
    hour: 10,
  });
  mocks.sql.mockResolvedValue([{ text: "Olá", previous: "" }]);
  mocks.published.mockResolvedValue({ revision: 2, config: make() });
  mocks.ai.mockResolvedValue({ activa: true });
});
it("revalida a versão e o especialista autorizado", async () => {
  expect(await chooseSpecialist("org", "chat", approval)).toMatchObject({
    ok: true,
    specialist: { agent: { id: "lia" } },
  });
  for (const diff of [{ revision: 3 }, { agent: "outro" }])
    expect(
      (await chooseSpecialist("org", "chat", { ...approval, ...diff })).ok,
    ).toBe(false);
});
it("respeita o pedido de atendimento humano, os horários e as permissões", async () => {
  mocks.sql.mockResolvedValueOnce([
    { text: "Quero um atendente", previous: "" },
  ]);
  expect((await chooseSpecialist("org", "chat", approval)).ok).toBe(false);
  mocks.context.mockResolvedValueOnce({
    channel: "wa:a",
    live: true,
    stage: "novo",
    hour: 19,
  });
  expect((await chooseSpecialist("org", "chat", approval)).ok).toBe(false);
  for (const mode of ["copilot", "observe", "human"] as const) {
    const team = make();
    team.channels["wa:a"] = mode;
    mocks.published.mockResolvedValueOnce({ revision: 2, config: team });
    expect((await chooseSpecialist("org", "chat", approval)).ok).toBe(false);
  }
  const team = make();
  team.agents[0]!.permissions = ["followup"];
  mocks.published.mockResolvedValueOnce({ revision: 2, config: team });
  expect((await chooseSpecialist("org", "chat", approval)).ok).toBe(false);
});
it("rejeita autorização implícita e remove perfis injetados nas etapas", () => {
  const data = {
    op: "create",
    conversation: "chat",
    title: "Retomada",
    steps: [{ mode: "automatic", hours: 1, recovery: approval }],
  };
  expect(
    followupInput.safeParse({
      ...data,
      recovery: { ...approval, authorized: false },
    }).success,
  ).toBe(false);
  expect(followupInput.parse(data)).toEqual({
    ...data,
    steps: [{ mode: "automatic", hours: 1 }],
  });
});
