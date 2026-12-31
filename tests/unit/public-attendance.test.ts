import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/agenda/presenca/route";
import { attendanceRequest, attendanceUrl } from "@/server/agenda/attendance";
import { BookingError } from "@/server/agenda/service";

const { sql, getSettings, computeAvailability, rescheduleBooking, publish } = vi.hoisted(() => ({
  sql: vi.fn(), getSettings: vi.fn(), computeAvailability: vi.fn(), rescheduleBooking: vi.fn(), publish: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ getSql: () => sql }));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ APP_BASE_URL: "https://crm.test", ENCRYPTION_KEY: "qa-key" }) }));
vi.mock("@/server/bot/auth", () => ({ resolveInstanceOrg: vi.fn() }));
vi.mock("@/server/events/bus", () => ({ publish }));
vi.mock("@/server/agenda/settings", () => ({ getSettings }));
vi.mock("@/server/agenda/availability", () => ({ computeAvailability }));
vi.mock("@/server/agenda/service", () => ({
  rescheduleBooking,
  BookingError: class extends Error { constructor(readonly code: string) { super(); } },
}));

const booked = {
  organization_id: "empresa", conversation_id: null, company: "Empresa", title: "Reunião <ABC>",
  duration_minutes: 30, limits: { bookingNotice: 4, bookingDays: 10 },
};
const start = new Date("2026-12-21T15:00Z");
const link = (action: "reagendar" | "confirmar" | "cancelar" = "reagendar") => attendanceUrl("reserva", start, action);
const slot = (time: string) => ({
  startUtc: new Date(time).toISOString(), endUtc: new Date(Date.parse(time) + 1800000).toISOString(),
});
const other = slot("2026-12-22T15:00Z"), later = slot("2026-12-28T15:00Z");
const post = (url: string, value = other.startUtc, origin = "https://crm.test") =>
  POST(new Request(url, { method: "POST", headers: { origin }, body: new URLSearchParams({ slot: value }) }));

beforeEach(() => {
  vi.useFakeTimers().setSystemTime(new Date("2026-12-21T09:00Z"));
  vi.clearAllMocks();
  vi.stubEnv("AGENDA", "on");
  vi.stubEnv("APP_BASE_URL", "https://crm.test");
  sql.mockResolvedValue([booked]);
  getSettings.mockResolvedValue({ slotMinutes: 30, timezone: "America/Sao_Paulo", minNoticeHours: 2, maxDaysAhead: 15 });
  computeAvailability.mockResolvedValue([slot(start.toISOString()), other, later]);
  rescheduleBooking.mockResolvedValue({ booking: { status: "agendada", scheduledAt: new Date(other.startUtc) }, meetingLink: null });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

it("mantém a assinatura ao navegar, mostra a reserva atual, omite o mesmo horário e só altera no POST", async () => {
  const html = await (await GET(new Request(link() + "&extra=ignorar"))).text();
  expect(html).toContain("Reunião &lt;ABC&gt;");
  expect(html).toContain("Horário atual");
  expect(html).not.toContain("extra=ignorar");
  expect(html).not.toContain("slot=" + encodeURIComponent(start.toISOString()));
  expect(computeAvailability).toHaveBeenCalledWith("empresa", expect.objectContaining({
    excludeBookingId: "reserva", settings: expect.objectContaining({ minNoticeHours: 4, maxDaysAhead: 10 }),
  }));
  const links = [...html.matchAll(/href="([^"]+)"/g)].map(item => new URL(item[1]!.replaceAll("&amp;", "&"), link()));
  expect(links.length).toBeGreaterThanOrEqual(3);
  for (const url of links) expect(attendanceRequest(url.searchParams)).toEqual({ id: "reserva", time: start.toISOString(), action: "reagendar" });
  const next = links.find(url => url.searchParams.get("week") === "2026-12-28")!;
  expect(await (await GET(new Request(next))).text()).toContain(encodeURIComponent(later.startUtc));
  const chosen = links.find(url => url.searchParams.has("slot"))!;
  expect(await (await GET(new Request(chosen))).text()).toContain("Reagendar reunião");
  expect(rescheduleBooking).not.toHaveBeenCalled();
  expect(sql.mock.calls.every(([parts]) => parts.join("").trim().startsWith("select"))).toBe(true);
  const result = await post(chosen.href);
  expect(await result.text()).toContain("Reunião reagendada");
  expect(rescheduleBooking).toHaveBeenCalledWith(expect.objectContaining({
    organizationId: "empresa", bookingId: "reserva", limits: booked.limits, startUtc: other.startUtc,
    expected: { conversationId: null, start: start.toISOString() },
  }));
});

it("bloqueia mudança de ação, parâmetros duplicados, outra origem e alteração da política", async () => {
  expect((await post(link().replace("reagendar", "confirmar"))).status).toBe(403);
  expect((await post(link() + "&id=outra")).status).toBe(403);
  expect((await post(link(), other.startUtc, "https://outra.test")).status).toBe(403);
  expect(sql).not.toHaveBeenCalled();
  sql.mockResolvedValue([{ ...booked, limits: { bookingReschedule: false, bookingCancel: false } }]);
  expect((await GET(new Request(link()))).status).toBe(410);
  expect((await post(link())).status).toBe(409);
  expect((await post(link("cancelar"))).status).toBe(409);
  expect(rescheduleBooking).not.toHaveBeenCalled();
  expect(publish).not.toHaveBeenCalled();
  expect(getSettings).not.toHaveBeenCalled();
});

it("recusa a reserva vencida, alterada, data inválida ou fora do prazo, duração diferente e colisão", async () => {
  sql.mockResolvedValueOnce([]);
  expect((await post(link())).status).toBe(409);
  for (const value of ["erro", start.toISOString(), "2026-12-21T08:00:00.000Z", "2026-12-21T12:00:00.000Z", "2027-01-05T12:00:00.000Z"]) {
    expect((await post(link(), value)).status).toBe(422);
  }
  sql.mockResolvedValueOnce([{ ...booked, duration_minutes: 60 }]);
  expect((await post(link())).status).toBe(409);
  expect(rescheduleBooking).not.toHaveBeenCalled();
  rescheduleBooking.mockRejectedValueOnce(new BookingError("slot_taken", "Conflito"));
  expect((await post(link())).status).toBe(409);
  computeAvailability.mockRejectedValueOnce(new Error("Google indisponível"));
  expect((await GET(new Request(link()))).status).toBe(503);
  vi.setSystemTime(start);
  expect((await post(link())).status).toBe(403);
});

it.each(["confirmar", "cancelar"] as const)("não executa %s em GET e limita o POST à empresa e à reserva da assinatura", async action => {
  const url = link(action);
  expect((await GET(new Request(url))).status).toBe(200);
  expect(publish).not.toHaveBeenCalled();
  expect(sql).toHaveBeenCalledTimes(1);
  expect((await post(url)).status).toBe(200);
  const [parts, ...args] = sql.mock.calls[2]!;
  expect(parts.join("")).toContain("not is_test");
  expect(args).toEqual(expect.arrayContaining(["empresa", "reserva", start.toISOString(), action === "confirmar" ? "confirmed" : "cancelled"]));
  expect(publish).toHaveBeenCalledWith("empresa", { type: "booking.updated", data: { bookingId: "reserva" } });
  expect(rescheduleBooking).not.toHaveBeenCalled();
});
