import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/calendar/availability/preview/route";

const mocks = vi.hoisted(() => ({
  session: vi.fn(), bookings: vi.fn(), google: vi.fn(), save: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({ requireSession: mocks.session }));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ APP_BASE_URL: "https://crm.example" }) }));
vi.mock("@/server/agenda/connectors/google", () => ({ listGoogleBusy: mocks.google }));
vi.mock("@/lib/db", async original => ({
  ...await original<typeof import("@/lib/db")>(),
  getDb: () => ({
    select() { return this; }, from() { return this; }, where: mocks.bookings,
    insert: mocks.save, update: mocks.save, delete: mocks.save,
  }),
}));

const owner = { role: "owner", userId: "u1", organizationId: "org-1" };
const draft = {
  timezone: "America/Sao_Paulo", connector: "google",
  slotMinutes: 45, bufferMinutes: 15, minNoticeHours: 0, maxDaysAhead: 1,
  weeklyHours: { mon: [{ start: "10:00", end: "12:00" }, { start: "13:00", end: "16:00" }] },
};

function preview(patch = {}, origin = "https://crm.example") {
  return POST(new Request("https://crm.example/api/calendar/availability/preview", {
    method: "POST", body: JSON.stringify({ ...draft, ...patch }),
    headers: { origin, "Content-Type": "application/json" },
  }));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("AGENDA", "on");
  vi.stubEnv("CRM_STRICT_BROWSER_AUTH", "true");
  vi.useFakeTimers({ toFake: ["Date"] });
  // Domingo em Brasília, embora seja segunda em UTC.
  vi.setSystemTime(new Date("2027-01-04T01:00:00Z"));
  mocks.session.mockResolvedValue(owner);
  mocks.bookings.mockResolvedValue([]);
  mocks.google.mockResolvedValue([]);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  expect(mocks.save).not.toHaveBeenCalled();
});

describe("Prévia das configurações da agenda", () => {
  it("usa o horário em edição, todos os turnos, a janela local e os conflitos do CRM e do Google", async () => {
    mocks.bookings.mockResolvedValue([{ id: "b", scheduledAt: new Date("2027-01-04T13:30Z"), durationMinutes: 20 }]);
    mocks.google.mockResolvedValue([{ startUtc: "2027-01-04T17:00Z", endUtc: "2027-01-04T17:30Z" }]);
    const res = await preview();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(mocks.google).toHaveBeenCalledWith(owner.organizationId,
      new Date("2027-01-03T03:00Z"), new Date("2027-01-05T03:00Z"), draft.timezone, undefined);
    expect(await res.json()).toEqual({
      from: "2027-01-03", to: "2027-01-04",
      slots: [14, 16, 18].map(hour => ({
        startUtc: "2027-01-04T" + hour + ":00:00.000Z",
        endUtc: "2027-01-04T" + hour + ":45:00.000Z",
      })),
    });
  });

  it("recalcula duração, intervalo e antecedência sem consultar o Google quando ele não está selecionado", async () => {
    const res = await preview({ connector: "zoom", slotMinutes: 60, minNoticeHours: 15 });
    expect((await res.json()).slots.map((s: { startUtc: string }) => s.startUtc)).toEqual([
      "2027-01-04T16:00:00.000Z", "2027-01-04T17:15:00.000Z",
    ]);
    expect(mocks.google).not.toHaveBeenCalled();
  });

  it("diferencia agenda fechada de erro do provedor sem expor detalhes ou sugerir horários ocupados", async () => {
    expect((await (await preview({ weeklyHours: {} })).json()).slots).toEqual([]);
    expect(mocks.google).not.toHaveBeenCalled();
    mocks.google.mockRejectedValue(new Error("detalhe interno"));
    const unavailable = await preview();
    expect(unavailable.status).toBe(503);
    expect(await unavailable.text()).not.toContain("detalhe interno");
  });

  it("impede acesso por outro site, perfis limitados e agenda desativada", async () => {
    expect((await preview({}, "https://outra.example")).status).toBe(403);
    mocks.session.mockResolvedValueOnce({ ...owner, role: "member" });
    expect((await preview()).status).toBe(403);
    const admin = { ...owner, role: "admin" };
    const policy = { modules: { settings: "read", calendar: "operate" }, scope: "all", triage: true, actions: [] };
    mocks.session.mockResolvedValueOnce({ ...admin, access: { policy, memberId: "m", confidential: false } });
    expect((await preview()).status).toBe(403);
    mocks.session.mockResolvedValueOnce({ ...admin, access: { policy: null, memberId: "m", confidential: true } });
    expect((await preview()).status).toBe(403);
    vi.stubEnv("AGENDA", "off");
    expect((await preview()).status).toBe(404);
    expect(mocks.bookings).not.toHaveBeenCalled();
    expect(mocks.google).not.toHaveBeenCalled();
  });

  it("rejeita outro tenant, dados de reserva, limites inválidos e turnos sobrepostos", async () => {
    for (const patch of [
      { organizationId: "outra" }, { excludeBookingId: "b" }, { sandbox: true }, { timezone: "Outra/Regiao" },
      { slotMinutes: 0 }, { maxDaysAhead: 61 }, { minNoticeHours: -1 }, { connector: "externo" },
      { weeklyHours: { mon: [{ start: "10:00", end: "11:00" }, { start: "10:59", end: "12:00" }] } },
      { weeklyHours: { sun: [{ start: "12:00", end: "24:30" }] } },
    ]) expect((await preview(patch)).status).toBe(422);
    expect(mocks.bookings).not.toHaveBeenCalled();
    expect(mocks.google).not.toHaveBeenCalled();
  });
});
