import { describe, expect, it, vi, beforeEach } from "vitest";
import { randomUUID } from "node:crypto";
import { POST } from "@/app/portal/api/tutor/route";
import { inviteStudent } from "@/server/academy/invite";
const mocks = vi.hoisted(() => ({
  student: vi.fn(),
  ai: vi.fn(),
  enabled: vi.fn(),
  send: vi.fn(),
  email: vi.fn(),
  session: vi.fn(),
  query: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ getSql: () => mocks.query }));
vi.mock("@/lib/ai", () => ({ chatJson: mocks.ai }));
vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: () => ({ allowed: true }),
}));
vi.mock("@/lib/auth/session", () => ({}));
vi.mock("@/server/mail/smtp", () => ({ sendAccountEmail: mocks.email }));
vi.mock("@/server/inbox/send", () => ({ sendText: mocks.send }));
vi.mock("@/server/customer-portal/access", () => ({
  portalOrganization: async () => "a",
  portalSession: mocks.session,
  portalEnabled: async () => true,
  portalUrl: (path: string) => "https://example.test/portal" + path,
}));
vi.mock("@/server/academy/access", () => ({ academyEnabled: mocks.enabled }));
vi.mock("@/server/academy/service", () => ({ studentData: mocks.student }));
vi.mock("@/server/oauth/puerta", () => ({ mismoOrigen: () => true }));
const courseId = randomUUID(),
  lessonId = randomUUID(),
  memberId = randomUUID();
const grant = {
  id: randomUUID(),
  memberId,
  courseId,
  serviceId: null,
  startsAt: null,
  endsAt: null,
};
beforeEach(() => {
  vi.resetAllMocks();
  mocks.enabled.mockResolvedValue(true);
  mocks.session.mockResolvedValue({ id: memberId, org: "a" });
});
describe("Tutor do portal", () => {
  const ask = () =>
    POST(
      new Request("https://example.test/portal/api/tutor", {
        method: "POST",
        body: JSON.stringify({ courseId, lessonId, question: "Como começar?" }),
      }),
    );
  it("bloqueia visitante e matrícula inválida antes do provedor", async () => {
    mocks.session.mockResolvedValueOnce(null);
    expect((await ask()).status).toBe(403);
    mocks.student.mockResolvedValue({
      courses: [
        { id: courseId, accessible: false, lessons: [{ id: lessonId }] },
      ],
    });
    expect((await ask()).status).toBe(403);
    expect(mocks.ai).not.toHaveBeenCalled();
  });
  it("limita o contexto à aula autorizada e não envia notas, links ou outras aulas", async () => {
    mocks.student.mockResolvedValue({
      courses: [
        {
          id: courseId,
          accessible: true,
          title: "Curso",
          lessons: [
            {
              id: lessonId,
              description: "Primeiro passo",
              url: "link-secreto",
            },
            { id: "outra", description: "conteúdo privado" },
          ],
        },
      ],
      progress: [{ note: "minha nota" }],
    });
    mocks.ai.mockResolvedValue({ ok: true, data: { answer: "Comece aqui" } });
    expect(await (await ask()).json()).toEqual({ answer: "Comece aqui" });
    const payload = JSON.stringify(mocks.ai.mock.calls[0]?.[1]);
    expect(payload).toContain("Primeiro passo");
    expect(payload).not.toMatch(/link-secreto|minha nota|conteúdo privado/);
    mocks.ai.mockRejectedValueOnce(Error("credencial secreta"));
    const res = await ask();
    expect(res.status).toBe(503);
    expect(await res.text()).not.toContain("credencial secreta");
  });
});
describe("Convite individual", () => {
  it("respeita canais selecionados e não envia WhatsApp sem conversa recente", async () => {
    mocks.query.mockResolvedValue([
      { email: "aluno@example.test", conversation: null },
    ]);
    mocks.email.mockResolvedValue(true);
    expect(
      await inviteStudent("a", grant, { email: true, whatsapp: true }),
    ).toContain("24 horas");
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.email).toHaveBeenCalledWith(
      expect.objectContaining({ url: expect.stringContaining(courseId) }),
    );
  });
  it("impede convite com módulo desativado", async () => {
    mocks.enabled.mockResolvedValue(false);
    await inviteStudent("a", grant, { email: true, whatsapp: true });
    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.email).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
  });
});
