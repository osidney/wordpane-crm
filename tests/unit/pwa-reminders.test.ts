import { beforeEach, it, expect, vi } from "vitest";
import { pushReminders } from "@/server/push/reminders";
import { defaultSlaSettings } from "@/lib/sla";
const m = vi.hoisted(() => ({
  pg: vi.fn(),
  execute: vi.fn(),
  notify: vi.fn(),
  config: vi.fn(),
  booking: vi.fn(),
  chat: vi.fn(),
  leads: vi.fn(),
}));
vi.mock("@/lib/db", () => ({
  getSql: () => m.pg,
  getDb: () => ({ execute: m.execute }),
}));
vi.mock("@/server/agenda/flag", () => ({ agendaEnabled: () => true }));
vi.mock("@/server/push/web", () => ({
  notifyEvent: m.notify,
  pushConfig: m.config,
}));
vi.mock("@/server/push/leads", () => ({ notifyRecentLeads: m.leads }));
vi.mock("@/server/access/scope", () => ({
  canReadBooking: m.booking,
  canReadConversation: m.chat,
  taskVisibility: () => null,
}));
vi.mock("@/server/sla/settings", () => ({ slaFor: () => defaultSlaSettings }));
const user = { userId: "u", role: "member", organizationId: "org" };
function target(...topics: string[]) {
  m.pg
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce(
      topics.map((topic) => ({ organization_id: "org", topic })),
    );
}
beforeEach(() => {
  vi.resetAllMocks();
  m.config.mockReturnValue({ publicKey: "test" });
});
it("ignora servidor sem credenciais e filtra módulos pelos tópicos", async () => {
  m.config.mockReturnValueOnce(undefined);
  await pushReminders();
  expect(m.pg).not.toHaveBeenCalled();
  target("inbox", "leads");
  await pushReminders();
  expect(m.leads).toHaveBeenCalledWith("org");
  expect(m.notify).not.toHaveBeenCalled();
});
it("agenda só admite criador com acesso; tarefa revalida acesso a cada destinatário", async () => {
  const now = new Date();
  target("calendar", "tasks");
  m.pg
    .mockResolvedValueOnce([
      { id: "b", scheduled_at: now, creator_user_id: "u", trigger_at: now },
    ])
    .mockResolvedValueOnce([
      { id: "t", due_at: now, reminder_minutes: 0, trigger_at: now },
    ]);
  await pushReminders();
  expect(m.notify).toHaveBeenCalledTimes(2);
  const booking = m.notify.mock.calls[0]![3];
  m.booking.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  expect(await booking({ ...user, userId: "outro" })).toBe(false);
  expect(await booking(user)).toBe(false);
  expect(await booking(user)).toBe(true);
  const task = m.notify.mock.calls[1]![3];
  m.pg.mockResolvedValueOnce([]).mockResolvedValueOnce([{}]);
  expect(await task(user)).toBe(false);
  expect(await task(user)).toBe(true);
});
it("SLA avisa apenas ciclos recém-vencidos, visíveis para responsável ou gestor", async () => {
  target("sla");
  m.execute.mockResolvedValue(
    [1, 16, 25].map((minutes) => ({
      id: "c",
      owner: "u",
      teams: [],
      channel: "whatsapp",
      since: new Date(Date.now() - minutes * 60000).toISOString(),
    })),
  );
  await pushReminders();
  expect(m.notify).toHaveBeenCalledTimes(1);
  const allowed = m.notify.mock.calls[0]![3];
  m.chat.mockResolvedValue(true);
  expect(await allowed({ ...user, userId: "outro" })).toBe(false);
  expect(await allowed(user)).toBe(true);
  expect(await allowed({ ...user, userId: "outro", role: "admin" })).toBe(true);
  m.chat.mockResolvedValue(false);
  expect(await allowed(user)).toBe(false);
});
