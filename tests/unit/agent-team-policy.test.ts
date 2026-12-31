import { it, expect, vi, beforeEach } from "vitest";
import { configSchema, route, review } from "@/lib/agent-team";
import { certificate, passed } from "@/server/ai/team-grade";
import { prepare } from "@/server/ai/team-confirm";
import { execute } from "@/server/ai/team-actions";
const { billing, slots, reserve, products, draft } = vi.hoisted(() => ({
  billing: vi.fn(),
  slots: vi.fn(),
  reserve: vi.fn(),
  products: vi.fn(),
  draft: vi.fn(),
}));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64") }),
}));
vi.mock("@/lib/db", () => ({ getSql: () => products }));
vi.mock("@/server/ai/authorized-billing", () => ({
  authorizedBilling: billing,
}));
vi.mock("@/server/agenda/module-active", () => ({ calendarModuleActive: async () => true }));
vi.mock("@/server/agenda/settings", () => ({
  getSettings: async () => ({ timezone: "America/Sao_Paulo" }),
}));
vi.mock("@/server/agenda/availability", () => ({ computeAvailability: slots }));
vi.mock("@/server/agenda/offers", () => ({ replaceOffers: reserve }));
vi.mock("@/server/agenda/service", () => ({ createSessionBooking: vi.fn() }));
vi.mock("@/server/proposals/access", () => ({
  proposalsEnabled: async () => true,
}));
vi.mock("@/server/proposals/service", () => ({ saveProposal: draft }));
vi.mock("@/server/analytics/period", () => ({
  businessTimezone: async () => "America/Sao_Paulo",
}));
vi.mock("@/server/tasks/service", () => ({ createTask: vi.fn() }));
vi.mock("@/server/bot/ficha", () => ({ upsertFicha: vi.fn() }));
vi.mock("@/server/bot/stage", () => ({ moverEtapaPorElCerebro: vi.fn() }));
vi.mock("@/server/followup/service", () => ({ followupCommand: vi.fn() }));
vi.mock("@/server/access/scope", () => ({
  canReadConversation: async () => true,
}));
const owner = { role: "owner", organizationId: "org", userId: "id" };
const team = configSchema.parse({
  enabled: true,
  channels: { wa: "auto" },
  agents: [
    {
      id: "a",
      name: "Lia",
      role: "Comercial",
      enabled: true,
      model: "",
      instructions: "",
      knowledge: "",
      tone: "",
      permissions: ["billing", "catalog", "discount"],
      cost: 0,
      policy: {
        automatic: ["billing"],
        chargeLimit: 10000,
        minScore: 85,
        discountPercent: 10,
      },
    },
  ],
  rules: [
    {
      id: "r",
      agent: "a",
      enabled: true,
      channel: "wa",
      stage: "",
      funnel: "",
      keywords: "",
      priority: 1,
      from: 0,
      until: 24,
    },
  ],
  links: [],
});
const agent = team.agents[0]!;
const scheduler: typeof agent = { ...agent, permissions: [...agent.permissions, "booking"] };
beforeEach(() => {
  vi.clearAllMocks();
});
it("vincula a nota à empresa e ao perfil avaliado, com expiração", () => {
  const token = certificate("org", agent, 85);
  expect(certificate("org", agent, 84)).toBeUndefined();
  expect(passed("org", agent, token)).toBe(true);
  expect(passed("outra", agent, token)).toBe(false);
  expect(passed("org", { ...agent, model: "outro" }, token)).toBe(false);
  expect(passed("org", agent, "inválido")).toBe(false);
  const time = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 86400001);
  try {
    expect(passed("org", agent, token)).toBe(false);
  } finally {
    time.mockRestore();
  }
});
it("não emite cobrança ao apresentar a oferta e respeita o limite autorizado", async () => {
  const d = route(team, {
    channel: "wa",
    hour: 12,
    funnel: "",
    stage: "",
    previous: "",
    text: "pagar",
  });
  expect(
    review(d, { action: "billing", reply: "", detail: "", summary: "" }),
  ).toBe("sending");
  for (const [ready, amountCents] of [
    [false, 200],
    [true, 10001],
    [true, 10000],
  ] as const) {
    billing.mockResolvedValueOnce(
      Response.json({
        ready,
        offerToken: "secret",
        terms: {
          amountCents,
          description: "Consultoria",
          dueDate: "2026-12-16",
          billingType: "PIX",
        },
      }),
    );
    const result = await prepare(owner, "thread", "billing", agent);
    if (ready && amountCents === 10000) {
      expect(result?.reply).toContain("CONFIRMO");
      expect(result?.reply).not.toContain("secret");
    } else expect(result).toBeNull();
  }
  expect(billing.mock.calls.every((c) => c[1].action === "status")).toBe(true);
});
it("recusa o convite se o agente não recebeu permissão para agendar", async () => {
  expect(await prepare(owner, "thread", "booking", agent, "Me envie o link da agenda")).toBeNull();
  expect(slots).not.toHaveBeenCalled();
  expect(reserve).not.toHaveBeenCalled();
});
it("oferece somente horários disponíveis para a conversa", async () => {
  slots
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([
      { label: "Terça, 15h", startUtc: "2026-12-15T18:00:00Z" },
    ]);
  expect(await prepare(owner, "thread", "booking", scheduler)).toMatchObject({
    challenge: undefined,
    reply: expect.stringContaining("Não encontrei horários livres"),
  });
  expect((await prepare(owner, "thread", "booking", scheduler))?.reply).toContain(
    "Terça, 15h",
  );
  expect(reserve).toHaveBeenCalledOnce();
});
it("não volta a oferecer sábado se não há nenhuma vaga em dia útil", async () => {
  const available = { startUtc: "2027-01-02T13:00:00Z", label: "sáb 2 jan, 10:00" };
  slots.mockResolvedValueOnce([available]);
  const result = await prepare(owner, "thread", "booking", scheduler, "Durante a semana não tem horário?");
  expect(result?.reply).toContain("Não encontrei horários livres nesse período");
  expect(result?.reply).not.toContain(available.label);
  expect(result?.challenge?.slots).toEqual([]);
  expect(reserve).toHaveBeenCalledWith("org", "thread", []);
});
it("cria rascunho com preço de catálogo e desconto fixo, rejeita homônimos", async () => {
  const product = {
    id: crypto.randomUUID(),
    name: "Consultoria",
    unit_cents: 35000,
  };
  products
    .mockResolvedValueOnce([product])
    .mockResolvedValueOnce([product, product]);
  const create = () =>
    execute(owner, "thread", "contact", agent, {
      action: "discount",
      detail: "Consultoria",
      reply: "",
      summary: "",
    });
  await create();
  expect(draft.mock.calls[0]?.[2].items[0].unitCents).toBe(31500);
  await expect(create()).rejects.toThrow("catalog");
  expect(draft).toHaveBeenCalledOnce();
});
