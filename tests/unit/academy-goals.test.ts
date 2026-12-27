import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextSteps } from "@/lib/academy-plan";
import type { StudentData } from "@/lib/academy";
import { goalSchema, ruleSchema } from "@/server/academy/rules";
import { academyTick } from "@/server/academy/worker";

const mocks = vi.hoisted(() => ({
  query: vi.fn(), email: vi.fn(), send: vi.fn(), allowed: vi.fn(), role: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ getSql: () => mocks.query }));
vi.mock("@/server/access/scope", () => ({ readCrmAccess: mocks.role }));
vi.mock("@/server/tasks/service", () => ({ createTask: vi.fn() }));
vi.mock("@/server/tasks/access", () => ({ tasksEnabled: async () => false }));
vi.mock("@/server/customer-portal/access", () => ({ portalUrl: () => "/portal" }));
vi.mock("@/server/mail/smtp", () => ({ sendAccountEmail: mocks.email }));
vi.mock("@/server/inbox/send", () => ({ sendText: mocks.send }));
vi.mock("@/server/academy/service", () => ({ studentData: mocks.allowed }));

function course(id: string, minutes = 10): StudentData["courses"][number] {
  return {
    id, minutes, title: id, description: "", category: "", instructor: "",
    cover: "", certificate: false, updatedAt: "", published: true, accessible: true,
    lessonCount: 1, lessons: [{
      title: "Início", module: "Módulo", description: "", minutes,
      url: "", id: "lesson", materials: [],
    }],
  };
}

describe("Plano de estudos", () => {
  it("prioriza prova disponível e depois a trilha, sem recomendar aulas bloqueadas", () => {
    const data: StudentData = {
      name: "Aluno", certificates: [],
      courses: [
        { ...course("bloqueado", 1), accessible: false },
        course("geral", 5), { ...course("próximo"), prerequisite: "base" }, course("base"),
      ],
      progress: [{ courseId: "base", lessonId: "lesson", done: true, note: "", seconds: 1, updatedAt: "2026-01-01" }],
    };
    expect(nextSteps(data).map((step) => step.course.id)).toEqual(["próximo", "geral"]);
    const exam = { minimum: 70, revision: "v1", limit: 1, scores: [] as number[], questions: [] };
    data.exams = { base: exam };
    expect(nextSteps(data)[0]?.reason).toMatch(/prova final/);
    exam.scores.push(60);
    expect(nextSteps(data).at(-1)?.exhausted).toBe(true);
    exam.scores[0] = 80;
    expect(nextSteps(data)[0]?.course.id).toBe("próximo");
  });

  it("sugere retomar o vídeo incompleto antes de iniciar outro treinamento", () => {
    const ongoing = course("retomar");
    const data: StudentData = {
      name: "Aluno", certificates: [], courses: [course("curto", 1), ongoing],
      progress: [{ courseId: ongoing.id, lessonId: "lesson", done: false, note: "", seconds: 60, updatedAt: "2026-01-01" }],
    };
    expect(nextSteps(data)[0]?.lesson).toEqual(ongoing.lessons[0]);
    expect(nextSteps(data)[0]?.course.id).toBe(ongoing.id);
    data.progress[0]!.done = true;
    expect(nextSteps(data)).toHaveLength(1);
  });

  it("mantém o comportamento de uma tentativa e exige opção explícita pelos envios", () => {
    const save = { action: "save", reminders: false, news: false, support: false };
    expect(ruleSchema.parse(save)).toMatchObject({
      startDays: 3, idleDays: 7, channel: "email", repeatDays: 7, limit: 1, weeklyGoal: 3, reminders: false,
    });
    expect(ruleSchema.safeParse({ action: "save" }).success).toBe(false);
    for (const invalid of [
      { startDays: 0 }, { idleDays: 91 }, { limit: 6 }, { repeatDays: 0 },
      { channel: "sms" }, { weeklyGoal: 3.5 },
    ]) expect(ruleSchema.safeParse({ ...save, ...invalid }).success).toBe(false);
    const goal = { personal: null, muted: true, whatsapp: false };
    expect(goalSchema.safeParse(goal).success).toBe(true);
    expect(goalSchema.safeParse({ ...goal, personal: 31 }).success).toBe(false);
    expect(goalSchema.safeParse({ ...goal, memberId: "outro" }).success).toBe(false);
  });
});

describe("Retomada de cursos", () => {
  const candidate = {
    org: "org", id: "member", contactId: "contact", userId: "admin", ownerRole: "owner",
    course: "course", event: "resume:100:0", channel: "whatsapp", changed: "2026-01-01",
  };
  const target = { id: "inbox", phone: "55 11 90000-0000", wa_identity: "phone" };
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.allowed.mockResolvedValue({ courses: [{ id: "course", accessible: true }] });
    mocks.query.mockResolvedValue([]);
    mocks.send.mockImplementation(async ({ beforeSend }) => beforeSend());
  });

  it("nunca substitui WhatsApp sem consentimento ou grupo por e-mail", async () => {
    for (const rows of [[], [{ ...target, wa_identity: "12345@g.us" }]]) {
      mocks.query.mockResolvedValueOnce([candidate]).mockResolvedValueOnce(rows);
      await academyTick();
    }
    expect(mocks.email).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.allowed).not.toHaveBeenCalled();
  });

  it("interrompe com permissão revogada, curso bloqueado ou lembrete já reservado", async () => {
    mocks.role.mockResolvedValueOnce({ policy: { modules: { settings: "operate" }, scope: "all", triage: true } });
    mocks.query.mockResolvedValueOnce([{ ...candidate, ownerRole: "admin" }]);
    await academyTick();
    expect(mocks.query).toHaveBeenCalledTimes(1);
    mocks.allowed.mockResolvedValueOnce({ courses: [{ id: "course", accessible: false }] });
    mocks.query.mockResolvedValueOnce([candidate]).mockResolvedValueOnce([target]);
    await academyTick();
    mocks.query.mockResolvedValueOnce([candidate]).mockResolvedValueOnce([target]).mockResolvedValueOnce([]);
    await academyTick();
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.email).not.toHaveBeenCalled();
  });

  it("confere o destino novamente antes da entrega e registra a falha se mudou", async () => {
    mocks.query.mockResolvedValueOnce([candidate]).mockResolvedValueOnce([target])
      .mockResolvedValueOnce([{ event: candidate.event }]).mockResolvedValueOnce([]);
    await academyTick();
    expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({
      conversationId: "inbox", expectedPhone: "5511900000000", organizationId: "org", automated: true,
    }));
    expect(mocks.query.mock.calls.at(-1)).toContain("failed");
    expect(mocks.email).not.toHaveBeenCalled();
  });

  it("registra o envio confirmado a uma conversa autorizada", async () => {
    mocks.query.mockResolvedValueOnce([candidate]).mockResolvedValueOnce([target])
      .mockResolvedValueOnce([{ event: candidate.event }]).mockResolvedValueOnce([target]);
    await academyTick();
    expect(mocks.query.mock.calls.at(-1)).toContain("done");
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(mocks.email).not.toHaveBeenCalled();
  });
});
