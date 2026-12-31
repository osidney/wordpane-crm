import postgres from "postgres";
import { expect, it, vi } from "vitest";
import type { SessionContext } from "@/lib/auth/session";
import { PG_CONNECTION_OPTIONS } from "@/lib/db";
import { conversationMeeting, meetingHistory } from "@/server/agenda/meeting-progress";
import { markBookingStatus } from "@/server/agenda/service";
import { resultsAgenda } from "@/server/analytics/results-operations";
import { resolvePeriod } from "@/server/analytics/period";
import { agendaEntries } from "@/server/agenda/events";

vi.mock("@/server/events/bus", () => ({ publish: vi.fn() }));
vi.mock("@/server/agenda/flag", () => ({ agendaEnabled: () => true }));

const url = process.env.AGENT_TEST_DB;
it.skipIf(!url)("isola reuniões e avisos, une lembretes antigos e impede desfechos inválidos ou duplicados", async () => {
  if (!url || new URL(url).hostname !== "127.0.0.1") throw Error("Somente banco local");
  const pg = postgres(url, { max: 2, ...PG_CONNECTION_OPTIONS });
  const globals = globalThis as typeof globalThis & { __wordpanecrmSql?: typeof pg };
  globals.__wordpanecrmSql = pg;
  const org = crypto.randomUUID(), id = crypto.randomUUID(), user = crypto.randomUUID();
  const session: SessionContext = { organizationId: org, userId: user, role: "owner" };
  const readOnly: SessionContext = { ...session, role: "member", access: {
    memberId: id, confidential: false, policy: { scope: "all", triage: true, modules: { calendar: "read", inbox: "read" }, actions: [] },
  } };
  const start = "2024-07-03T01:30:00.000Z";
  try {
    await pg`insert into organization(id,name) values(${org},'Teste')`;
    await pg`insert into "user"(id,name,email) values(${user},'Teste',${user+"@example.invalid"})`;
    await pg`insert into member(id,organization_id,user_id) values(${id},${org},${user})`;
    await pg`insert into contact(id,organization_id,name,wa_identity) values(${id},${org},'Cliente','1234567')`;
    await pg`insert into conversation(id,organization_id,contact_id,assignee_id) values(${id},${org},${id},${id})`;
    await pg`insert into booking(id,organization_id,contact_id,conversation_id,source,scheduled_at,duration_minutes,attendance)
      values(${id},${org},${id},${id},'ai',${start},30,'confirmed')`;
    expect((await meetingHistory(session, id))?.notices).toEqual([]);
    await pg`insert into meeting_notice(organization_id,booking_id,sequence,scheduled_at,kind,channel,minutes,status,detail) values
      (${org},${id},0,${start},'reminder','chat',30,'sent','privado'),
      (${org},${id},0,${start},'reminder','email',30,'uncertain','interrupted'),
      (${org},${id},0,${start},'attendance','pipeline',0,'sent','privado')`;
    await pg`insert into meeting_reminder_delivery values(${id},${start},30,'sent'),(${id},${start},60,'sent')`;
    const history = await meetingHistory(session, id);
    expect(history?.notices).toHaveLength(4);
    expect(history?.notices.filter(n => n.channel === "legacy").map(n => n.minutes)).toEqual([60]);
    expect(history?.day).toBe("2024-07-02");
    expect(JSON.stringify(history)).not.toContain("privado");
    expect(JSON.stringify(history)).not.toContain("interrupted");
    expect(history?.notices.find(n => n.channel === "email")?.guidance).toContain("interrompido");
    const limited = await meetingHistory(readOnly, id);
    expect(limited?.writable).toBe(false);
    expect(limited?.notices).toHaveLength(3);
    const other = { ...session, organizationId: crypto.randomUUID() };
    expect(await meetingHistory(other, id)).toBeNull();
    expect(await conversationMeeting(other, id)).toBeNull();
    expect((await conversationMeeting(session, id))?.confirmed).toBe(true);
    expect(await agendaEntries(org, "2024-07-02", "2024-07-02", "America/Sao_Paulo", "meet", undefined, session, undefined, user)).toMatchObject([{ id, confirmed: true }]);
    const outcome = { organizationId: org, bookingId: id, status: "realizada" as const, scheduledAtUtc: start };
    await expect(markBookingStatus({ ...outcome, organizationId: other.organizationId })).rejects.toMatchObject({ code: "not_found" });
    await expect(markBookingStatus({ ...outcome, scheduledAtUtc: "2024-07-03T02:30:00Z" })).rejects.toMatchObject({ code: "invalid" });
    const results = await Promise.allSettled([markBookingStatus(outcome), markBookingStatus(outcome)]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    await expect(markBookingStatus({ ...outcome, status: "no_show" })).rejects.toMatchObject({ code: "invalid" });
    await pg`insert into booking(id,organization_id,kind,status,scheduled_at,duration_minutes) values
      (${id+"test"},${org},'session','agendada','2024-07-03 09:00',30),
      (${id+"block"},${org},'block','agendada','2024-07-03 10:00',30),
      (${id+"cancel"},${org},'session','cancelada','2024-07-03 11:00',30),
      (${id+"absent"},${org},'session','agendada','2024-07-03 12:00',30),
      (${id+"future"},${org},'session','agendada','2099-07-03 11:00',30)`;
    await pg`update booking set is_test=true where id=${id+"test"}`;
    for (const suffix of ["block","cancel","future"]) {
      await expect(markBookingStatus({ organizationId: org, bookingId: id+suffix, status: "realizada" })).rejects.toMatchObject({ code: "invalid" });
    }
    await markBookingStatus({ organizationId: org, bookingId: id+"absent", status: "no_show" });
    const period = resolvePeriod({ from: "2024-07-01", to: "2024-07-04", timezone: "America/Sao_Paulo" });
    expect((await resultsAgenda(session, period))?.current).toEqual({ done: 1, absent: 1, pending: 0, confirmed: 1, cancelled: 1, upcoming: 0 });
  } finally {
    await pg`delete from organization where id=${org}`;
    await pg`delete from "user" where id=${user}`;
    await pg.end();
    delete globals.__wordpanecrmSql;
  }
});
