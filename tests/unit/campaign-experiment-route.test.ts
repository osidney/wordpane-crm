import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/campaigns/route";

const mocks = vi.hoisted(() => ({
  session: vi.fn(), outcomes: vi.fn(), suggestion: vi.fn(), analysis: vi.fn(),
  report: vi.fn(), groups: vi.fn(), deliver: vi.fn(), sql: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({ requireSession: mocks.session }));
vi.mock("@/server/access/authorize", () => ({ authorizeCrmRequest: async () => undefined }));
vi.mock("@/server/campaigns/report", () => ({ campaignReport: mocks.report, campaignVariantStats: mocks.groups }));
vi.mock("@/server/campaigns/service", () => ({ enabled: async () => true }));
vi.mock("@/server/campaigns/outcomes", () => ({ campaignOutcomes: mocks.outcomes }));
vi.mock("@/server/campaigns/experiment-ai", () => ({ suggestVariation: mocks.suggestion, suggestNextTest: mocks.analysis }));
vi.mock("@/server/campaigns/worker", () => ({ deliver: mocks.deliver }));
vi.mock("@/server/branding", () => ({ getBranding: async () => ({ currency: "BRL" }) }));
vi.mock("@/lib/db", () => ({ getSql: () => mocks.sql }));
vi.mock("@/server/oauth/puerta", () => ({ mismoOrigen: () => true }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: () => ({ allowed: true }) }));
vi.mock("@/server/inbox/ingest", () => ({}));
vi.mock("@/server/whatsapp/templates", () => ({}));
vi.mock("@/server/access/scope", () => ({}));
vi.mock("@/server/campaigns/consent", () => ({}));

const url = "http://localhost/api/campaigns";
const id = "00000000-0000-4000-8000-000000000001";
const idea = { op: "suggestVariation", body: "Bom dia!", goal: "replies" };
const post = (body: unknown) => POST(new Request(url, { method: "POST", body: JSON.stringify(body) }));
const report = () => GET(new Request(url + "?id=" + id));
function session(modules: Record<string, string>) {
  mocks.session.mockResolvedValue({ userId: "user", organizationId: "org", role: "member",
    access: { memberId: "member", confidential: false, policy: { scope: "all", triage: true, actions: [], modules } } });
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("CRM_STRICT_BROWSER_AUTH", "false");
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  mocks.report.mockResolvedValue({ variants: [], rows: [], more: false });
  mocks.groups.mockResolvedValue([{ variant: 1 }, { variant: 2 }]);
  mocks.outcomes.mockResolvedValue({ currency: "BRL", variants: [] });
  mocks.analysis.mockResolvedValue({ data: { observation: "Dados", nextTest: "Sugestão" } });
  mocks.suggestion.mockResolvedValue({ data: { body: "Boa tarde!", reason: "Saudação" } });
});
afterEach(() => {
  vi.unstubAllEnvs();
  expect(mocks.sql).not.toHaveBeenCalled();
  expect(mocks.deliver).not.toHaveBeenCalled();
});

it("exige operação em Campanhas e acesso à IA e bloqueia consultas no simulador", async () => {
  session({ campaigns: "read", agent: "read" });
  expect((await post(idea)).status).toBe(403);
  session({ campaigns: "operate" });
  expect((await post(idea)).status).toBe(403);
  session({ campaigns: "operate", agent: "read" });
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
  expect((await post(idea)).status).toBe(409);
  expect(mocks.suggestion).not.toHaveBeenCalled();
});

it("rejeita dados adicionais no pedido de sugestão e não envia a mensagem", async () => {
  session({ campaigns: "operate", agent: "read" });
  expect((await post({ ...idea, contacts: ["contato"] })).status).toBe(422);
  expect((await post(idea)).status).toBe(200);
  expect(mocks.suggestion).toHaveBeenCalledExactlyOnceWith("org", idea.body, idea.goal);
});

it("não consulta vendas para relatórios ou IA sem acesso simultâneo a Resultados e Funis", async () => {
  session({ campaigns: "operate", agent: "read", results: "read" });
  expect(await (await report()).json()).not.toHaveProperty("outcomes");
  session({ campaigns: "operate", agent: "read", pipeline: "read" });
  expect((await post({ op: "suggestNextTest", id, goal: "sales" })).status).toBe(200);
  expect(mocks.groups).toHaveBeenCalledWith("org", id);
  expect(mocks.analysis).toHaveBeenCalledWith("org", await mocks.groups.mock.results[0]!.value, undefined, "sales");
  expect(mocks.outcomes).not.toHaveBeenCalled();
});

it("usa a moeda, organização e campanha autorizadas", async () => {
  session({ campaigns: "read", pipeline: "read", results: "read" });
  expect(await (await report()).json()).toHaveProperty("outcomes.currency", "BRL");
  expect(mocks.outcomes).toHaveBeenCalledExactlyOnceWith("org", id, "BRL");
});
