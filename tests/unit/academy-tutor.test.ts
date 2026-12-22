import { it, expect, vi, beforeEach } from "vitest";
const mocks = vi.hoisted(() => ({
  chat: vi.fn(),
  student: vi.fn(),
  log: vi.fn(),
}));
vi.mock("@/lib/api", () => ({
  parseBody: async (req: Request) => ({ ok: true, data: await req.json() }),
}));
vi.mock("@/lib/ai", () => ({ chatJson: mocks.chat }));
vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: () => ({ allowed: true }),
}));
vi.mock("@/server/oauth/puerta", () => ({ mismoOrigen: () => true }));
vi.mock("@/server/academy/access", () => ({ academyEnabled: () => true }));
vi.mock("@/server/academy/insights", () => ({ recordQuestion: mocks.log }));
vi.mock("@/server/academy/service", () => ({ studentData: mocks.student }));
vi.mock("@/server/customer-portal/access", () => ({
  portalOrganization: () => "org",
  portalSession: () => ({ id: "student" }),
}));
import { POST } from "@/app/portal/api/tutor/route";
const send = () =>
  POST(
    new Request("https://mock.test/portal/api/tutor", {
      method: "POST",
      body: JSON.stringify({
        courseId: "course",
        lessonId: "lesson",
        question: "Como começar?",
      }),
    }),
  );
const target = {
  id: "course",
  accessible: true,
  lessons: [
    { id: "lesson", title: "Aula", transcript: "00:16 Abrir a agenda." },
    { id: "other", transcript: "não enviar" },
  ],
};
beforeEach(() => {
  vi.clearAllMocks();
  mocks.student.mockResolvedValue({ courses: [target] });
  mocks.log.mockResolvedValue(undefined);
});
it("nega aulas sem acesso antes de consultar o provedor", async () => {
  mocks.student.mockResolvedValue({
    courses: [{ ...target, accessible: false }],
  });
  expect((await send()).status).toBe(403);
  expect(mocks.chat).not.toHaveBeenCalled();
});
it("retorna a passagem real e não envia outras aulas", async () => {
  mocks.chat.mockResolvedValue({
    ok: true,
    data: { answer: "Abra a agenda.", source: 1 },
  });
  expect(await (await send()).json()).toEqual({
    answer: "Abra a agenda.",
    excerpt: { seconds: 16, text: "Abrir a agenda." },
  });
  expect(JSON.stringify(mocks.chat.mock.calls[0]?.[1])).not.toContain(
    "não enviar",
  );
  expect(mocks.log).toHaveBeenCalledWith("org", "course", "lesson", "student");
});
it("descarta referências inexistentes e não falha se a métrica não for registrada", async () => {
  mocks.chat.mockResolvedValue({
    ok: true,
    data: { answer: "Resposta", source: 91 },
  });
  mocks.log.mockRejectedValue(new Error("db"));
  expect(await (await send()).json()).toEqual({ answer: "Resposta" });
});
