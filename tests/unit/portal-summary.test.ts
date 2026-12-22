import { test, vi, expect } from "vitest";
import { portalSummary, resumeCourse } from "@/app/portal/portal-summary";
import type { StudentData } from "@/lib/academy";
import { portalFinance } from "@/server/customer-portal/records";
import { portalRequests } from "@/server/customer-portal/requests";
import { scheduleAppointments } from "@/server/vertical-scheduling/service";

vi.mock("@/lib/db", () => ({ getSql: () => () => [] }));
vi.mock("@/server/asaas/types", () => ({ todayInBrazil: () => "2026-12-22" }));
vi.mock("@/server/academy/service", () => ({ studentData: vi.fn() }));
vi.mock("@/server/task-flows/store", () => ({
  sharedProgress: async () => [],
}));
vi.mock("@/server/verticals/access", () => ({
  enabledVerticals: async () => [],
}));
vi.mock("@/server/aesthetics/service", () => ({
  aestheticsPortalView: vi.fn(),
}));
vi.mock("@/server/petshop/service", () => ({ petshopPortalView: vi.fn() }));
vi.mock("@/server/vertical-scheduling/service", () => ({
  scheduleAppointments: vi.fn(async () => [
    {
      status: "booked",
      service: "Atendimento",
      starts: new Date("2099-01-01"),
    },
    {
      status: "cancelled",
      service: "Cancelado",
      starts: new Date("2099-01-01"),
    },
  ]),
}));
vi.mock("@/server/customer-portal/requests", () => ({
  portalRequests: vi.fn(async () => [
    { id: "t", title: "Chamado", status: "waiting", updatedAt: new Date() },
  ]),
}));
vi.mock("@/server/customer-portal/records", () => ({
  portalFinance: vi.fn(async () => ({
    entries: [
      { amount: 100, date: "2026-12-20", status: "OVERDUE" },
      { amount: 200, date: "2026-12-30", status: "PENDING" },
      { amount: 300, date: "2026-12-30", status: "RECEIVED" },
    ],
  })),
  portalProposals: async () => [
    { status: "published", validity: "2026-12-25" },
    { status: "published", validity: "2026-12-20" },
    { status: "accepted", validity: "2026-12-31" },
  ],
}));
const user = {
  org: "o",
  contactId: "c",
  id: "m",
  email: "teste@example.test",
  name: "Teste",
};
test("painel financeiro separa pendências vencidas da agenda futura e protege suporte", async () => {
  vi.clearAllMocks();
  const data = await portalSummary(
    { ...user, role: "finance" },
    null,
    [],
    false,
    true,
  );
  expect(data.amount).toBe(300);
  expect(data.pending.map((x) => x.date)).toEqual([
    "2026-12-20",
    "2026-12-25",
    "2026-12-30",
  ]);
  expect(data.upcoming.map((x) => x.date)).toEqual([
    "2026-12-25",
    "2026-12-30",
  ]);
  expect(portalRequests).not.toHaveBeenCalled();
});
test("painel de suporte restringe agenda ao contato e não carrega financeiro", async () => {
  vi.clearAllMocks();
  const data = await portalSummary(
    { ...user, role: "support" },
    null,
    [],
    false,
    true,
    { clinic: true, barber: false, aesthetics: null, pets: null },
  );
  expect(portalFinance).not.toHaveBeenCalled();
  expect(portalRequests).toHaveBeenCalledWith("o", "c");
  expect(data.pending.map((x) => x.kind)).toEqual(["solicitacao"]);
  expect(scheduleAppointments).toHaveBeenCalledWith(
    "o",
    "clinic",
    expect.objectContaining({ contact: "c" }),
  );
  expect(data.upcoming.map((x) => x.title)).toEqual(["Atendimento"]);
});
test("trilha respeita bloqueios e prova mesmo com todas as aulas concluídas", () => {
  const data = {
    courses: ["a", "b", "c"].map((id, i) => ({
      id,
      title: id,
      path: "Trilha",
      lessonCount: 1,
      lessons: [{ id }],
      accessible: i !== 2,
    })),
    progress: ["a", "b"].map((id) => ({
      courseId: id,
      lessonId: id,
      done: true,
      updatedAt: "2026-12-20",
    })),
    exams: { b: { scores: [25], minimum: 70 } },
  } as unknown as StudentData;
  expect(resumeCourse(data)).toMatchObject({
    name: "Trilha",
    done: 1,
    total: 3,
    action: "Fazer prova",
    href: "/portal?guia=cursos&curso=b&aula=b",
  });
  data.exams!.b!.scores.push(100);
  expect(resumeCourse(data)).toBeNull();
});
