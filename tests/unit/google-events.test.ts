import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { readGoogleAgenda } from "@/server/agenda/google-events";
import { listGoogleBusy } from "@/server/agenda/connectors/google";
import { computeAvailability, findSlot } from "@/server/agenda/availability";
import { DEFAULT_CALENDAR_SETTINGS } from "@/server/agenda/settings";
import { agentCalendar } from "@/server/agenda/agent-booking";

const { credentials, bookings, request, cachedToken } = vi.hoisted(() => ({
  credentials: vi.fn(), bookings: vi.fn(), request: vi.fn(), cachedToken: vi.fn(),
}));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ APP_BASE_URL: "https://crm.test", GOOGLE_CAL_BASE_URL: "https://calendar.test", GOOGLE_OAUTH_BASE_URL: "https://oauth.test" }),
}));
vi.mock("@/server/agenda/connectors/google-credentials", () => ({
  getGoogleCredentials: credentials, getCachedGoogleToken: cachedToken, setCachedGoogleToken: vi.fn(),
}));
vi.mock("@/lib/db", async () => ({
  schema: await import("@/lib/db/schema"),
  getDb: () => ({ select: () => ({ from: () => ({ where: bookings }) }) }),
}));

const org = "empresa-teste";
const zone = "America/Sao_Paulo";
const read = (titles = false) => readGoogleAgenda(org, "2026-12-31", "2027-01-01", zone, titles);
const holiday = { id: "feriado-privado", start: { date: "2026-12-31" }, end: { date: "2027-01-02" } };
const query = (call: number) => new URL(request.mock.calls[call]![0]).searchParams;

beforeEach(() => {
  vi.stubGlobal("fetch", request);
  credentials.mockResolvedValue({
    status: "connected", calendarId: "b/c@empresa.test", clientId: "a", clientSecret: "b", refreshToken: "c",
  });
  bookings.mockResolvedValue([]);
  cachedToken.mockReturnValueOnce(null).mockReturnValue("acesso");
  request.mockResolvedValueOnce(Response.json({ access_token: "acesso" }));
});
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Google Agenda na programação do CRM", () => {
  it("a agenda e os agentes interpretam o mesmo horário quando o fuso vem separado", async () => {
    const items = [{
      id: "horario",
      start: { dateTime: "2026-12-31T17:00:00", timeZone: "America/New_York" },
      end: { dateTime: "2026-12-31T17:30:00", timeZone: "America/New_York" },
    }];
    request.mockResolvedValueOnce(Response.json({ items })).mockResolvedValueOnce(Response.json({ items }));
    const [entry] = await read();
    expect(entry).toMatchObject({ day: "2026-12-31", time: "19:00", endTime: "19:30" });
    const [interval] = await listGoogleBusy(org, new Date("2026-12-30"), new Date("2027-01-02"), zone);
    expect(new Date(interval!.startUtc).getTime()).toEqual(entry?.instant);
    expect(interval?.endUtc).toBe("2026-12-31T22:30:00.000Z");
  });

  it("bloqueia para a IA os dois dias e revalida ao confirmar, inclusive com a agenda externa oculta", async () => {
    const settings = agentCalendar({ ...DEFAULT_CALENDAR_SETTINGS, connector: "google", googleVisibility: "hidden" });
    const now = new Date("2026-12-29T10:00:00Z");
    const options = { settings, now, fromISO: "2026-12-30", toISO: "2027-01-04" };
    const blocked = () => Response.json({ timeZone: zone, items: [holiday] });
    request.mockResolvedValueOnce(blocked()).mockResolvedValueOnce(blocked())
      .mockResolvedValueOnce(Response.json({ items: [{ id: holiday.id, status: "cancelled" }] }));
    const slots = await computeAvailability(org, options);
    expect([...new Set(slots.map(s => s.startUtc.slice(0, 10)))]).toEqual(["2026-12-30", "2027-01-04"]);
    const desired = "2026-12-31T13:00:00Z";
    expect(await findSlot(org, desired, { settings, now })).toBeNull();
    expect(await findSlot(org, desired, { settings, now })).not.toBeNull();
    expect(request).toHaveBeenCalledTimes(4);
  });

  it("mostra os dias 31 e 1, sem deslocar a data civil nem incluir o dia 2", async () => {
    request.mockResolvedValueOnce(Response.json({ timeZone: "Asia/Tokyo", items: [holiday] }));
    const rows = await readGoogleAgenda(org, "2026-12-30", "2027-01-02", zone, false);
    expect(rows.map(e => e.day)).toEqual(["2026-12-31", "2027-01-01"]);
    expect(rows[0]).toMatchObject({
      kind: "google", time: "", allDay: true, status: "Ocupado", name: "Ocupado", channel: "Google Agenda",
    });
    expect(rows[0]?.id).not.toEqual(rows[1]?.id);
    expect(JSON.stringify(rows)).not.toContain(holiday.id);
    expect(credentials).toHaveBeenCalledWith(org);
    expect(request.mock.calls[1]![0]).toContain("/calendars/b%2Fc%40empresa.test/events?");
    expect(query(1).get("timeMin")).toBe("2026-12-30T03:00:00.000Z");
    expect(query(1).get("timeMax")).toBe("2027-01-03T03:00:00.000Z");
    expect(query(1).get("fields")).not.toMatch(/summary|visibility|description|attendees/);
    expect(request.mock.calls[1]![1].cache).toBe("no-store");
    expect(request.mock.calls[1]![1].signal).toBe(request.mock.calls[0]![1].signal);
  });

  it("expande recorrências no Google, pagina e exclui as reservas locais pelo vínculo da empresa", async () => {
    const linked = { ...holiday, id: "vinculada", visibility: "public", summary: "Reunião restrita" };
    request.mockResolvedValueOnce(Response.json({ items: [linked, holiday], nextPageToken: "next" }))
      .mockResolvedValueOnce(Response.json({ items: [holiday, { id: "removido", status: "cancelled" }] }));
    bookings.mockImplementationOnce((condition: SQL) => {
      const { sql, params } = new PgDialect().sqlToQuery(condition);
      expect(sql).toContain('"booking"."organization_id" = $1');
      expect(sql).toContain('"booking"."external_ref" in');
      expect(sql).not.toMatch(/scheduled_at|creator_user_id|status/);
      expect(params).toEqual([org, linked.id, holiday.id]);
      return [{ ref: linked.id }];
    });
    const rows = await read(true);
    expect(query(1).get("singleEvents")).toBe("true");
    expect(query(2).get("pageToken")).toBe("next");
    expect(query(1).get("fields")).toContain("visibility,summary");
    expect(rows.map(e => e.name)).toEqual(["Ocupado", "Ocupado"]);
    expect(bookings).toHaveBeenCalledOnce();
  });

  it("aplica o fuso da empresa, corta a virada à meia-noite e respeita o fim exclusivo", async () => {
    request.mockResolvedValueOnce(Response.json({ items: [
      { id: "a", start: { dateTime: "2027-01-01T02:30:00Z" }, end: { dateTime: "2027-01-01T03:30:00Z" } },
      { id: "b", start: { dateTime: "2026-12-31T17:00:00", timeZone: "America/New_York" },
        end: { dateTime: "2027-01-01T00:00:00-03:00" } },
      { id: "c", start: { date: "2026-12-28" }, end: { date: "2026-12-31" } },
      { id: "d", start: { date: "2027-01-01" }, end: { date: "2027-02-01" } },
    ] }));
    expect((await read()).map(e => [e.day, e.time, e.endTime])).toEqual([
      ["2026-12-31", "19:00", "24:00"], ["2026-12-31", "23:30", "24:00"],
      ["2027-01-01", "", undefined], ["2027-01-01", "00:00", "00:30"],
    ]);
  });

  it("omite dados pessoais, só permite título explicitamente público e diferencia os eventos livres", async () => {
    const items = ["public", "private", "confidential", "default", undefined].map((visibility, i) => ({
      ...holiday, id: "evento-" + i, visibility, summary: i === 0 ? "Aula aberta" : "Privado",
      description: "Pessoal", attendees: [{ email: "externo@empresa.test" }],
      transparency: i === 2 ? "transparent" : "opaque", end: { date: "2027-01-01" },
    }));
    request.mockResolvedValueOnce(Response.json({ items }));
    const rows = await read(true);
    expect(rows.map(e => e.name)).toEqual(["Aula aberta", "Ocupado", "Livre", "Ocupado", "Ocupado"]);
    expect(rows.filter(e => !e.privateEvent)).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toMatch(/Privado|Pessoal|externo@/);
    request.mockResolvedValueOnce(Response.json({ items }));
    expect(JSON.stringify(await read(false))).not.toContain("Aula aberta");
    request.mockResolvedValueOnce(Response.json({ items }));
    const slots = await listGoogleBusy(org, new Date("2026-12-31"), new Date("2027-01-02"), zone);
    expect(slots).toHaveLength(4);
    expect(query(3).get("fields")).not.toContain("summary");
  });

  it("reflete edições e cancelamentos sem acumular cópias", async () => {
    request.mockResolvedValueOnce(Response.json({ items: [holiday] }))
      .mockResolvedValueOnce(Response.json({ items: [{ ...holiday, start: { date: "2027-01-01" } }] }))
      .mockResolvedValueOnce(Response.json({ items: [{ id: holiday.id, status: "cancelled" }] }));
    const before = await read();
    expect(await read()).toEqual([before[1]]);
    expect(await read()).toEqual([]);
  });

  it("não devolve uma agenda parcial ou livre quando faltam dados", async () => {
    request.mockResolvedValueOnce(Response.json({ items: [holiday], nextPageToken: "mais" }))
      .mockResolvedValueOnce(Response.json({}));
    await expect(read()).rejects.toThrow("Resposta incompleta");
    expect(bookings).not.toHaveBeenCalled();
    credentials.mockResolvedValueOnce(null);
    await expect(read()).rejects.toThrow("Reconecte");
  });

  it("interrompe paginação sem fim sem apresentar os primeiros eventos como lista completa", async () => {
    request.mockImplementation(async () => Response.json({ items: [holiday], nextPageToken: "mais" }));
    await expect(read()).rejects.toThrow("Consulta de agenda incompleta");
    expect(request).toHaveBeenCalledTimes(21); // OAuth + 20 páginas
    expect(bookings).not.toHaveBeenCalled();
  });

  it("preserva a mudança de horário de verão em um dia com 23 horas", async () => {
    request.mockResolvedValueOnce(Response.json({ items: [
      { id: "verão", start: { dateTime: "2027-03-14T06:30:00Z" }, end: { dateTime: "2027-03-14T07:30:00Z" } },
    ] }));
    const rows = await readGoogleAgenda(org, "2027-03-14", "2027-03-14", "America/New_York", false);
    expect(query(1).get("timeMin")).toBe("2027-03-14T05:00:00.000Z");
    expect(query(1).get("timeMax")).toBe("2027-03-15T04:00:00.000Z");
    expect(rows[0]).toMatchObject({ day: "2027-03-14", time: "01:30", endTime: "03:30" });
  });

  it("usa o mesmo prazo de leitura no broker e no Google", async () => {
    vi.stubEnv("WORDPANE_GOOGLE_CLIENT_ID", "");
    vi.stubEnv("WORDPANE_GOOGLE_BROKER_ORIGIN", "https://broker.test");
    vi.stubEnv("WORDPANE_GOOGLE_INSTALLATION_KEY", "teste");
    credentials.mockResolvedValueOnce({ status: "connected", clientId: "wordpane-managed", calendarId: "primary" });
    request.mockResolvedValueOnce(Response.json({ items: [] }));
    await read();
    expect(request.mock.calls[0]![1].signal).toBeInstanceOf(AbortSignal);
    expect(request.mock.calls[1]![1].signal).toBe(request.mock.calls[0]![1].signal);
  });
});
