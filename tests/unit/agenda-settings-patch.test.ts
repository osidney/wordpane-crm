import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CALENDAR_SETTINGS, LIMITS, upsertSettings } from "@/server/agenda/settings";

const db = vi.hoisted(() => ({
  read: vi.fn(), insert: vi.fn(), update: vi.fn(), stages: vi.fn(),
}));
vi.mock("@/lib/db", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/db")>(),
  getDb: () => ({
    select() { return this; }, from() { return this; }, where() { return this; }, limit: db.read,
    insert() { return this; }, values: db.insert, onConflictDoUpdate: db.update,
  }),
  getSql: () => db.stages,
}));

beforeEach(() => {
  vi.resetAllMocks();
  db.insert.mockReturnThis();
  db.read.mockResolvedValue([DEFAULT_CALENDAR_SETTINGS]);
});

// Drizzle descarta as chaves undefined ao montar o SET.
function updatedColumns() {
  const set = db.update.mock.calls[0]![0].set;
  return Object.fromEntries(Object.entries(set).filter(([, value]) => value !== undefined));
}

describe("Alterações parciais da Agenda", () => {
  it("retorna os dados persistidos e mantém um conector alterado durante o ajuste de horários", async () => {
    const weeklyHours = { sat: [{ start: "10:00", end: "11:00" }] };
    const persisted = { ...DEFAULT_CALENDAR_SETTINGS, weeklyHours, connector: "google", reminderMinutes: [15] };
    db.read.mockResolvedValueOnce([DEFAULT_CALENDAR_SETTINGS]).mockResolvedValueOnce([persisted]);

    const result = await upsertSettings("org", { weeklyHours, meetingLink: undefined });
    expect(updatedColumns()).toEqual({ weeklyHours, updatedAt: expect.any(Date) });
    expect(result).toEqual(persisted);
  });

  it("mantém os padrões no primeiro cadastro e restringe o callback do Google ao conector", async () => {
    db.read.mockResolvedValueOnce([]);
    await upsertSettings("org", { connector: "google" });
    expect(db.insert).toHaveBeenCalledWith(expect.objectContaining({
      ...DEFAULT_CALENDAR_SETTINGS, organizationId: "org", connector: "google",
    }));
    expect(updatedColumns()).toEqual({ connector: "google", updatedAt: expect.any(Date) });
  });

  it("preserva os valores explícitos zero, null e lista vazia e normaliza os limites", async () => {
    db.read.mockResolvedValueOnce([{
      ...DEFAULT_CALENDAR_SETTINGS, bufferMinutes: 15, meetingLink: "https://example.com", reminderMinutes: [60],
    }]);
    await upsertSettings("org", {
      slotMinutes: 500, bufferMinutes: 0, minNoticeHours: 0, meetingLink: null, reminderMinutes: [],
    });
    expect(updatedColumns()).toEqual({
      slotMinutes: LIMITS.slotMinutes.max, bufferMinutes: 0, minNoticeHours: 0, meetingLink: null,
      reminderMinutes: [], updatedAt: expect.any(Date),
    });
  });

  it("mescla somente o aviso editado e as duas etapas validadas, sem restaurar as demais preferências", async () => {
    db.read.mockResolvedValueOnce([{
      ...DEFAULT_CALENDAR_SETTINGS, meetingNotices: { confirmedStage: "first", chat: true },
    }]);
    db.stages.mockResolvedValue([
      { id: "first", position: 1, funnelId: "sales" },
      { id: "second", position: 2, funnelId: "sales" },
    ]);
    await upsertSettings("org", { meetingNotices: { attendedStage: "second", message: " Até lá! " } });
    const columns = updatedColumns();
    expect(columns).toEqual({ meetingNotices: expect.anything(), updatedAt: expect.any(Date) });
    const query = new PgDialect().sqlToQuery(db.update.mock.calls[0]![0].set.meetingNotices);
    expect(query.sql).toContain("||");
    expect(JSON.parse(String(query.params[0]))).toEqual({
      confirmedStage: "first", attendedStage: "second", message: "Até lá!",
    });
  });
});
