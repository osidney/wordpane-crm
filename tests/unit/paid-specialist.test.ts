import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Campaign } from "@/lib/marketing";
import { advice, reallocation } from "@/lib/paid-specialist";
import {
  canGuard,
  guardDecision,
  tickPaidGuard,
} from "@/server/marketing/paid-guard";
import {
  setPaidGuard,
  paidDiagnosis,
} from "@/server/marketing/paid-specialist";
const { db, owner, fetcher, report, chat } = vi.hoisted(() => ({
  db: vi.fn(),
  owner: vi.fn(),
  fetcher: vi.fn(),
  report: vi.fn(),
  chat: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ getSql: () => db }));
vi.mock("@/lib/ai", () => ({ chatJson: chat }));
vi.mock("@/server/marketing/analytics/queries", () => ({
  getMarketingReport: report,
}));
vi.mock("@/server/marketing/access", async (importActual) => ({
  ...(await importActual<typeof import("@/server/marketing/access")>()),
  marketingOwner: owner,
}));
vi.mock("@/server/marketing/connectors", () => ({
  marketingZernioToken: async () => "fake",
}));
vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: () => ({ allowed: true }),
}));
const base: Campaign = {
  name: "Grupo",
  id: "one",
  accountId: "123",
  provider: "google",
  status: "active",
  ads: [],
  spend: 200,
  leads: 12,
  qualified: 3,
  revenue: 20,
  sales: 1,
  paid: 20,
  impressions: 1000,
  clicks: 23,
  proposals: 2,
  conversations: 7,
};
const second: Campaign = {
  ...base,
  id: "two",
  sales: 3,
  revenue: 300,
  spend: 50,
};
const evidence = {
  same: true,
  same_name: true,
  running: true,
  fresh: true,
  spend: "257.39",
  exceeded: true,
  expired: false,
};
const rule = {
  id: "rule",
  owner_id: "owner",
  organization_id: "org",
  provider: "google",
  campaign_id: "one",
  account_id: "123",
  campaign_name: "Grupo",
  currency: "BRL",
  state: "armed",
  manager_id: "mgr",
};
const auth = {
  action: "arm",
  approved: true,
  name: "Grupo",
  currency: "BRL",
  timezone: "UTC",
  provider: "google",
  account: "123",
  campaign: "one",
  threshold: 25000,
};
const query = {
  selection: { days: 7, currency: "BRL", provider: "google", account: "123" },
  campaign: "one",
  ai: true,
};
beforeEach(() => {
  vi.stubGlobal("fetch", fetcher.mockReset());
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  vi.stubEnv("MARKETING_ADS_AUTOPILOT", "1");
  vi.stubEnv("MARKETING_ZERNIO_WRITES", "1");
  owner
    .mockReset()
    .mockResolvedValue({ organizationId: "org", userId: "owner" });
  db.mockReset();
  chat.mockReset();
  report.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("conserva o gasto simulado, limita os dois lados e não mistura contas", () => {
  const r = reallocation(base, [second], 20)!;
  expect(r.amount).toBe(10);
  expect(r.source + r.destination).toBe(250);
  expect(
    reallocation(base, [{ ...second, accountId: "456" }], 20),
  ).toBeUndefined();
  expect(reallocation(base, [second], 30)).toBeUndefined();
  expect(reallocation({ ...base, leads: 1 }, [second], 20)).toBeUndefined();
  expect(advice({ ...base, leads: 0 })).toContain("Valide");
});
it("exige autorização do proprietário e o vínculo da campanha", async () => {
  owner.mockResolvedValueOnce(null);
  await setPaidGuard(auth);
  await setPaidGuard({ ...auth, approved: false });
  await setPaidGuard({ ...auth, threshold: 0 });
  await setPaidGuard({ ...auth, campaign: "ungrouped" });
  expect(db).not.toHaveBeenCalled();
  db.mockResolvedValueOnce([{ id: "rule" }]);
  expect(await setPaidGuard(auth)).toContain("ativada");
  expect(db.mock.calls[0]).toContain("org");
  expect(fetcher).not.toHaveBeenCalled();
});
it.each([
  "MARKETING_ADS_AUTOPILOT",
  "MARKETING_ZERNIO_WRITES",
  "WORDPANE_LOCAL_SIMULATOR",
])("bloqueia o worker sem habilitação · %s", async (key) => {
  vi.stubEnv(key, key === "WORDPANE_LOCAL_SIMULATOR" ? "1" : "0");
  expect(canGuard()).toBe(false);
  await tickPaidGuard();
  expect(db).not.toHaveBeenCalled();
  expect(fetcher).not.toHaveBeenCalled();
});
it.each([
  { same: false },
  { running: false },
  { fresh: false },
  { spend: null },
  { exceeded: false },
  { same_name: false },
  { expired: true },
])("não executa com evidência inválida %j", (extra) => {
  expect(guardDecision({ ...evidence, ...extra }).state).not.toBe("sending");
});
it.each([true, false])(
  "revalida pausa geral antes da confirmação externa, ativo=%s",
  async (running) => {
    db.mockResolvedValueOnce([])
      .mockResolvedValueOnce([rule])
      .mockResolvedValueOnce([evidence])
      .mockResolvedValueOnce([{ id: "rule" }])
      .mockResolvedValueOnce([evidence])
      .mockResolvedValueOnce([rule])
      .mockResolvedValueOnce([{ ...evidence, running }])
      .mockResolvedValueOnce([]);
    fetcher
      .mockResolvedValueOnce(
        Response.json(
          {
            change: {
              id: "stage",
              type: "campaign_status",
              status: "staged",
              accountId: "mgr",
              platform: "google",
              adAccountId: "123",
              targetId: "one",
              body: { platform: "google", status: "paused" },
            },
          },
          { status: 202 },
        ),
      )
      .mockResolvedValueOnce(Response.json({ status: "paused" }));
    await tickPaidGuard();
    expect(fetcher).toHaveBeenCalledTimes(running ? 2 : 1);
    expect(JSON.parse(fetcher.mock.calls[0]![1].body)).toEqual({
      stage: true,
      status: "paused",
      platform: "google",
    });
    expect(db.mock.calls.at(-1)).toContain(running ? "accepted" : "review");
  },
);
it("impede execução duplicada quando outro trabalhador reservou a campanha", async () => {
  db.mockResolvedValueOnce([])
    .mockResolvedValueOnce([rule])
    .mockResolvedValueOnce([evidence])
    .mockResolvedValueOnce([]);
  await tickPaidGuard();
  expect(fetcher).not.toHaveBeenCalled();
});
it("envia ao especialista só indicadores agregados e omite dados do cliente", async () => {
  report.mockResolvedValue({
    alerts: [],
    campaigns: [base],
    leads: [
      {
        name: "Pessoa sigilosa",
        campaignId: "one",
        provider: "google",
        accountId: "123",
        qualified: true,
        sale: true,
      },
    ],
  });
  chat.mockResolvedValue({
    ok: true,
    data: {
      diagnosis: "Diagnóstico",
      nextStep: "Revisar",
      measurement: "ROAS",
    },
  });
  const r = await paidDiagnosis(query);
  expect(r.result?.team).toEqual([
    { name: "Sem responsável na conversa", leads: 1, sales: 1, qualified: 1 },
  ]);
  expect(JSON.stringify(chat.mock.calls)).not.toContain("Pessoa sigilosa");
  expect(JSON.stringify(chat.mock.calls)).not.toContain("Grupo");
  expect(JSON.stringify(chat.mock.calls)).toContain("impressions");
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
  expect((await paidDiagnosis(query)).result?.source).toContain("Simulador");
  expect(chat).toHaveBeenCalledTimes(1);
});
