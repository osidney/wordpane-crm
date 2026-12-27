import { describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/agent/missions/route";
import { GET as radar } from "@/app/api/agent/missions/radar/route";
import { POST as planner } from "@/app/api/agent/missions/plan/route";
import {
  GET as expertise,
  POST as train,
} from "@/app/api/agent/expertise/route";
const { user, run, db } = vi.hoisted(() => ({
  user: { role: "member", organizationId: "A" },
  run: vi.fn(),
  db: vi.fn(),
}));
vi.mock("@/lib/api", () => ({
  withAuth:
    (handler: (s: unknown, r: Request) => Promise<Response>) =>
    (req: Request) =>
      handler(user, req),
  apiError: (status: number) => new Response(null, { status }),
  parseBody: () => {
    throw Error("não deve processar o corpo");
  },
}));
vi.mock("@/lib/db", () => ({ getSql: db }));
vi.mock("@/server/ai/missions", () => ({ runMission: run }));
vi.mock("@/server/ai/team-store", () => ({ published: vi.fn() }));
vi.mock("@/server/ai/learning-lab", () => ({ compareLearning: vi.fn() }));
vi.mock("@/server/management/diagnose", () => ({ diagnose: vi.fn() }));
vi.mock("@/server/analytics/period", () => ({ businessTimezone: vi.fn() }));
vi.mock("@/server/oauth/puerta", () => ({
  mismoOrigen: (r: Request) => r.headers.get("origin") === "https://demo.test",
}));
vi.mock("@/lib/ai", () => ({ chatJson: vi.fn() }));
vi.mock("@/lib/auth/crm-access", () => ({ canUseModule: () => true }));
describe("fronteira da central de missões", () => {
  it("bloqueia a consulta e escrita do membro antes de acessar dados", async () => {
    user.role = "member";
    for (const handler of [GET, radar, expertise, POST, train, planner]) {
      const result = await handler(
        new Request("https://demo.test", {
          headers: { origin: "https://demo.test" },
        }),
      );
      expect(result.status).toBe(403);
    }
    expect(run).not.toHaveBeenCalled();
    expect(db).not.toHaveBeenCalled();
  });
  it("rejeita as escritas do proprietário de outra origem", async () => {
    user.role = "owner";
    for (const handler of [POST, train, planner]) {
      const r = await handler(
        new Request("https://demo.test", {
          method: "POST",
          headers: { origin: "https://other.test" },
        }),
      );
      expect(r.status).toBe(403);
    }
    expect(run).not.toHaveBeenCalled();
    expect(db).not.toHaveBeenCalled();
  });
});
