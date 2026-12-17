import { expect, it, vi } from "vitest";
import { POST } from "@/app/api/agent/diagnostics/route";
import { GET } from "@/app/api/agent/ranking/route";
import { empty } from "@/lib/agent-team";

const { session, queries, providers } = vi.hoisted(() => ({
  session: { organizationId: "org_a", role: "owner" },
  queries: vi.fn(),
  providers: vi.fn(),
}));
vi.mock("@/lib/api", () => ({
  withAuth:
    (fn: (s: typeof session, r: Request) => Promise<Response>) =>
    (req: Request) =>
      fn(session, req),
  apiError: (code: number) => new Response(null, { status: code }),
  parseBody: async (
    req: Request,
    schema: { parse: (v: unknown) => unknown },
  ) => ({ ok: true, data: schema.parse(await req.json()) }),
}));
vi.mock("@/lib/db", () => ({ getSql: () => queries }));
vi.mock("@/server/ai/team-store", () => ({ accounts: async () => [] }));
vi.mock("@/server/ai/settings", () => ({ vistaAjustesIa: providers }));
vi.mock("@/server/ai/audio-credentials", () => ({
  audioSettingsView: async () => ({ transcript: false }),
}));
vi.mock("@/server/ai/voice-provider", () => ({
  storedVoice: async () => null,
}));
vi.mock("@/server/ai/team-critical", () => ({ criticalPassed: () => true }));
vi.mock("@/server/ai/team-grade", () => ({ passed: () => true }));
vi.mock("@/server/agenda/flag", () => ({ agendaEnabled: () => true }));
vi.mock("@/server/agenda/settings", () => ({
  getSettings: async () => ({ weeklyHours: {}, connector: "enlace-fijo" }),
}));
vi.mock("@/server/asaas/access", () => ({ asaasEnabled: () => false }));
vi.mock("@/server/verticals/access", () => ({
  enabledVerticals: async () => [],
}));
vi.mock("@/server/analytics/period", () => ({
  businessTimezone: async () => "UTC",
  resolvePeriod: () => ({ start: new Date(), end: new Date() }),
}));
const req = (revision = 0) =>
  new Request("http://localhost/api/agent/diagnostics", {
    method: "POST",
    body: JSON.stringify({ config: empty, revision, organizationId: "outra" }),
  });
it("não deixa atendentes consultarem diagnóstico e metas", async () => {
  session.role = "member";
  try {
    expect((await POST(req())).status).toBe(403);
    expect((await GET()).status).toBe(403);
    expect(queries).not.toHaveBeenCalled();
    expect(providers).not.toHaveBeenCalled();
  } finally {
    session.role = "owner";
  }
});
it("ignora organização injetada, exige a revisão atual e omite dados da credencial", async () => {
  queries.mockImplementation((text: string[]) =>
    text.join("").includes("agent_team_version")
      ? [{ revision: 0, entries: 7 }]
      : [],
  );
  providers.mockResolvedValue({
    activa: true,
    origen: "org",
    credencial: {
      proveedor: "openai",
      modelo: "teste",
      baseUrl: "url-reservada",
      tokenLast4: "xxxx",
      motivo: "segredo",
    },
  });
  const res = await POST(req());
  expect(res.status).toBe(200);
  const body = await res.text();
  expect(body).toContain("7 entradas");
  expect(body).not.toMatch(/segredo|xxxx|url-reservada/);
  expect((await POST(req(1))).status).toBe(409);
  expect((await GET()).status).toBe(200);
  for (const [, ...args] of queries.mock.calls) {
    expect(args).toContain("org_a");
    expect(args).not.toContain("outra");
  }
});
