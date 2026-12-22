import { afterEach, expect, it, vi } from "vitest";
import { analyzeSchedule } from "@/server/agenda/brief";
const { chat, session } = vi.hoisted(() => ({
  chat: vi.fn(),
  session: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({ getSessionOrNull: session }));
vi.mock("@/server/agenda/flag", () => ({ agendaEnabled: () => true }));
vi.mock("@/lib/ai", () => ({ chatJson: chat }));
vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: () => ({ allowed: true }),
}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});
const viewer = { organizationId: "demo", role: "owner" };
const stats = [12, 2, 3, 4, 1, 0];
it("recusa acesso sem sessão e indicadores com texto", async () => {
  session.mockResolvedValueOnce(null).mockResolvedValueOnce(viewer);
  expect(await analyzeSchedule(stats)).toContain("perfil");
  expect(await analyzeSchedule(["Cliente", 2, 3, 4, 1, 0])).toContain(
    "Atualize",
  );
  expect(chat).not.toHaveBeenCalled();
});
it("o simulador prioriza falhas sem tocar no provedor", async () => {
  session.mockResolvedValue(viewer);
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
  expect(await analyzeSchedule([1, 2, 3, 4, 5, 6])).toContain("falhas");
  expect(chat).not.toHaveBeenCalled();
});
it("o modelo só recebe seis contagens e uma instrução fixa", async () => {
  session.mockResolvedValue(viewer);
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  chat.mockResolvedValue({
    ok: true,
    data: { analysis: "Revise os atrasos." },
  });
  expect(await analyzeSchedule(stats)).toBe("Revise os atrasos.");
  expect(JSON.parse(chat.mock.calls[0]![1][1].content)).toEqual({
    hoje: 12,
    proximasDuasHoras: 2,
    automaticas: 3,
    pendencias: 4,
    atrasos: 1,
    falhas: 0,
  });
});
