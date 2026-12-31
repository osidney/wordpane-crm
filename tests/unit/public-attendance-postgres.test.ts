import postgres from "postgres";
import { expect, it, vi } from "vitest";
import { PG_CONNECTION_OPTIONS } from "@/lib/db";
import { attendanceUrl } from "@/server/agenda/attendance";
import { GET, POST } from "@/app/api/agenda/presenca/route";

const provider = vi.hoisted(() => ({
  move: vi.fn(async () => {}),
  busy: vi.fn(async () => [] as { startUtc: string; endUtc: string }[]),
}));
vi.mock("@/server/events/bus", () => ({ publish: vi.fn() }));
vi.mock("@/server/agenda/connectors/google", () => ({ listGoogleBusy: provider.busy }));
vi.mock("@/server/agenda/connectors", () => ({ bindConnector: async () => ({ updateMeeting: provider.move }) }));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ APP_BASE_URL: "https://crm.test", ENCRYPTION_KEY: "qa-key" }) }));

const url = process.env.AGENT_TEST_DB;
it.skipIf(!url)("reagenda reserva manual sem conversa uma única vez e revoga os links antigos", async () => {
  if (!url || new URL(url).hostname !== "127.0.0.1") throw Error("Somente banco local");
  const pg = postgres(url, { max: 4, ...PG_CONNECTION_OPTIONS });
  const globals = globalThis as typeof globalThis & { __wordpanecrmSql?: typeof pg };
  globals.__wordpanecrmSql = pg;
  const org = crypto.randomUUID(), booking = crypto.randomUUID(), contact = crypto.randomUUID();
  const start = new Date(Date.now() + 3 * 86400000);
  const link = attendanceUrl(booking, start, "reagendar");
  const oldCancel = attendanceUrl(booking, start, "cancelar");
  try {
    vi.stubEnv("APP_BASE_URL", "https://crm.test");
    vi.stubEnv("AGENDA", "on");
    await pg`insert into organization(id,name) values(${org},'Teste')`;
    await pg`insert into contact(id,organization_id,name,wa_identity) values(${contact},${org},'Ana','5511999999999')`;
    const hours = Object.fromEntries(["mon","tue","wed","thu","fri","sat","sun"].map(day => [day, [{ start: "09:00", end: "18:00" }]]));
    await pg`insert into calendar_settings(id,organization_id,weekly_hours,slot_minutes,connector,timezone)
      values(${org},${org},${pg.json(hours)},30,'google','America/Sao_Paulo')`;
    await pg`insert into booking(id,organization_id,contact_id,scheduled_at,duration_minutes,notice_context,
      notice_ready,external_ref,connector,meeting_link)
      values(${booking},${org},${contact},${start.toISOString()},30,'{"origin":"manual","limits":{"bookingNotice":12}}',
        true,'evento','google','https://meet.example.com/agenda')`;
    const html = await (await GET(new Request(link))).text();
    const target = new URL(html.match(/class="slot" href="([^"]+)"/)![1]!.replaceAll("&amp;", "&"), link);
    const slot = target.searchParams.get("slot")!;
    expect(Date.parse(slot)).toBeGreaterThan(Date.now() + 12 * 3600000 - 1000);
    const post = (url: URL | string = target) => POST(new Request(url, {
      method: "POST", headers: { origin: "https://crm.test" }, body: new URLSearchParams({ slot }),
    }));
    provider.busy.mockResolvedValueOnce([{ startUtc: slot, endUtc: new Date(Date.parse(slot) + 1800000).toISOString() }]);
    expect((await post()).status).toBe(409);
    expect(provider.move).not.toHaveBeenCalled();
    expect(await pg`select booking_id from meeting_notice where organization_id=${org}`).toHaveLength(0);
    const attempts = await Promise.all([post(), post()]);
    expect(attempts.map(response => response.status).sort()).toEqual([200,409]);
    expect(provider.move).toHaveBeenCalledTimes(1);
    expect(provider.move).toHaveBeenCalledWith("evento", { startUtc: slot, durationMinutes: 30, timezone: "America/Sao_Paulo" });
    expect((await GET(new Request(link))).status).toBe(410);
    expect((await post(oldCancel)).status).toBe(409);
    expect(await pg`select notice_sequence from booking where organization_id=${org} and scheduled_at=${slot}
      and id=${booking} and status='agendada'`).toEqual([{ notice_sequence: 1 }]);
    expect(await pg`select kind from meeting_notice where organization_id=${org} and booking_id=${booking}
      and sequence=1 and channel='email' and status='pending'`).toEqual([{ kind: "rescheduled" }]);
  } finally {
    vi.unstubAllEnvs();
    await pg`delete from organization where id=${org}`;
    await pg.end();
    delete globals.__wordpanecrmSql;
  }
});
