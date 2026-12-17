import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/agent/catalog-resources/route";

const { query, ai, member } = vi.hoisted(() => ({
  query: vi.fn(async (..._args: unknown[]) => [
    {
      company: "Empresa",
      knowledge: 2,
      catalog: 4,
      google: true,
      finance: true,
    },
  ]),
  ai: vi.fn(async () => ({
    ok: true,
    provider: { token: "privado", model: "modelo-local" },
  })),
  member: { role: "owner", organizationId: "org-a" },
}));
vi.mock("@/lib/api", () => ({
  withAuth: (f: (s: typeof member) => Promise<Response>) => () => f(member),
  apiError: (status: number) => new Response(null, { status }),
}));
vi.mock("@/lib/db", () => ({ getSql: () => query }));
vi.mock("@/lib/ai/provider", () => ({ resolveAiProvider: ai }));
vi.mock("@/server/branding", () => ({
  getBranding: async () => ({ name: "Marca Aurora" }),
}));
vi.mock("@/server/agenda/settings", () => ({
  getSettings: async () => ({
    minNoticeHours: 48,
    maxDaysAhead: 7,
    connector: "google",
  }),
}));
vi.mock("@/server/agenda/flag", () => ({ agendaEnabled: () => true }));
vi.mock("@/server/asaas/access", () => ({ asaasEnabled: () => false }));
vi.mock("@/server/proposals/access", () => ({
  proposalsEnabled: async () => false,
}));
vi.mock("@/lib/auth/crm-access", () => ({ canUseModule: () => true }));
beforeEach(() => {
  member.role = "owner";
  vi.clearAllMocks();
});
it("verifica apenas a organização da sessão, sem credenciais e com os módulos disponíveis", async () => {
  const response = await GET();
  expect(await response.json()).toEqual({
    company: "Marca Aurora",
    knowledge: 2,
    catalog: 0,
    google: true,
    calendar: true,
    finance: false,
    ai: true,
    model: "modelo-local",
    notice: 48,
    days: 7,
  });
  expect(query.mock.calls[0]!.slice(1)).toEqual(Array(6).fill("org-a"));
  expect(ai).toHaveBeenCalledWith("org-a");
  expect(response.headers.get("cache-control")).toContain("no-store");
});
it("impede acesso à configuração de outros perfis", async () => {
  member.role = "member";
  expect((await GET()).status).toBe(403);
  expect(query).not.toHaveBeenCalled();
  expect(ai).not.toHaveBeenCalled();
});
