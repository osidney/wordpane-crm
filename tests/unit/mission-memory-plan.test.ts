import { expect, it, vi } from "vitest";
import { POST } from "@/app/api/agent/missions/plan/route";
const { read, judge } = vi.hoisted(() => ({ read: vi.fn(), judge: vi.fn() }));
vi.mock("@/lib/api", () => ({
  withAuth:
    (fn: (session: unknown, r: Request) => Promise<Response>) =>
    (req: Request) =>
      fn({ role: "owner", organizationId: "empresa" }, req),
  parseBody: async (req: Request) => ({ ok: true, data: await req.json() }),
  apiError: vi.fn(),
}));
vi.mock("@/lib/auth/crm-access", () => ({ canUseModule: () => true }));
vi.mock("@/server/oauth/puerta", () => ({ mismoOrigen: () => true }));
vi.mock("@/server/analytics/period", () => ({
  businessTimezone: async () => "UTC",
}));
vi.mock("@/server/ai/company-memory", () => ({ approvedGuidance: read }));
vi.mock("@/lib/ai", () => ({ chatJson: judge }));
it("Atlas só usa memória e provedor quando a empresa pede o plano de IA", async () => {
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  try {
    const goal = "Revisar propostas comerciais";
    const run = (useAI: boolean) =>
      POST(
        new Request("http://localhost/api/agent/missions/plan", {
          method: "POST",
          body: JSON.stringify({ goal, area: "sales", useAI }),
        }),
      );
    await run(false);
    expect(read).not.toHaveBeenCalled();
    expect(judge).not.toHaveBeenCalled();
    const guidance = ["Priorizar propostas próximas do vencimento."];
    read.mockResolvedValue(guidance);
    judge.mockResolvedValue({ ok: false });
    const result = await (await run(true)).json();
    expect(result.source).toBe("fallback");
    expect(read).toHaveBeenCalledWith("empresa");
    expect(JSON.parse(judge.mock.calls[0]?.[1][1].content)).toEqual({
      goal,
      guidance,
    });
  } finally {
    vi.unstubAllEnvs();
  }
});
