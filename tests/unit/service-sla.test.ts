import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { defaultSlaSettings, slaClock, slaStatus, slaTarget } from "@/lib/sla";
import { getSql } from "@/lib/db";
import { listConversations } from "@/server/inbox/queries";
import { resolvePeriod } from "@/server/analytics/period";
import { slaReport } from "@/server/sla/report";

describe("Relógio de SLA", () => {
  it("pausa fora do expediente, no fim de semana e em feriados", () => {
    const clock = slaClock({ ...defaultSlaSettings, businessHours: true, holidays: ["2026-12-14"] }, "America/Sao_Paulo", {
      fri: [{ start: "09:00", end: "18:00" }],
      mon: [{ start: "09:00", end: "18:00" }],
      tue: [{ start: "09:00", end: "18:00" }],
    });
    const start = new Date("2026-12-11T20:55:00.000Z");
    const due = clock.after(start, 15);
    expect(due.toISOString()).toBe("2026-12-15T12:10:00.000Z");
    expect(clock.seconds(start, due)).toBe(900);
    expect(slaStatus({ since: start.toISOString(), warningAt: clock.after(start, 10).toISOString(), dueAt: due.toISOString(), notify: true },
      Date.parse("2026-12-15T12:08:00Z"))).toBe("warning");
  });

  it("usa a meta mais curta das equipes configuradas antes da meta do canal", () => {
    const config = { ...defaultSlaSettings, channels: { whatsapp: 20 }, teams: { a: 12, b: 7 } };
    expect(slaTarget(config, "whatsapp", ["b", "a"])).toBe(7);
    expect(slaTarget(config, "whatsapp", ["c"])).toBe(20);
    expect(slaTarget(config, "instagram", [])).toBe(15);
  });
});

it.skipIf(process.env.SERVICE_SLA_DATABASE_QA !== "1")("calcula espera, transferência da Elo, autoria e conversão no Postgres", async () => {
  if (!["127.0.0.1", "localhost", "[::1]"].includes(new URL(process.env.DATABASE_URL!).hostname)) throw new Error("Use um banco local.");
  const sql = getSql();
  const org = "qa-sla-" + randomUUID();
  const user = org + "-user";
  const operator = org + "-member";
  const conversation = org + "-chat";
  const contact = org + "-contact";
  const stage = org + "-won";
  const lead = org + "-lead";
  const session = { organizationId: org, userId: user, role: "owner" };
  try {
    await sql`insert into organization (id,name,slug) values(${org},'SLA QA',${org})`;
    await sql`insert into "user" (id,name,email) values(${user},'Lia QA',${user + "@example.test"})`;
    await sql`insert into member (id,organization_id,user_id,role) values(${operator},${org},${user},'owner')`;
    await sql`insert into settings_module values(${org},'sla',default)`;
    await sql`insert into contact (id,organization_id,channel,name,wa_identity) values(${contact},${org},'whatsapp','Estúdio QA','5511999999999')`;
    await sql`insert into conversation (id,organization_id,contact_id,assignee_id,last_inbound_at)
      values(${conversation},${org},${contact},${operator},'2026-12-10 12:04:00')`;
    await sql`insert into pipeline_stage (id,organization_id,name,position,kind) values(${stage},${org},'Ganho QA',0,'won')`;
    await sql`insert into lead (id,organization_id,contact_id,stage_id,created_at) values(${lead},${org},${contact},${stage},'2026-12-10 11:59:00')`;
    await sql`insert into lead_stage_event (id,organization_id,lead_id,contact_id,to_stage_id,to_stage_name,to_stage_kind,occurred_at)
      values(${lead + "-close"},${org},${lead},${contact},${stage},'Ganho QA','won','2026-12-10 12:31:00')`;
    await sql`insert into message (id,organization_id,conversation_id,direction,origin,status,created_at)
      values(${org + "-a"},${org},${conversation},'in','operator','read','2026-12-10 12:00:00'),
        (${org + "-b"},${org},${conversation},'in','operator','read','2026-12-10 12:04:00'),
        (${org + "-c"},${org},${conversation},'out','operator','sent','2026-12-10 12:05:00')`;
    const now = new Date("2026-12-10T12:10:00Z");
    const waiting = (await listConversations(org, undefined, now, undefined, session))[0];
    expect(waiting?.sla).toMatchObject({ since: "2026-12-10T12:00:00.000Z", dueAt: "2026-12-10T12:15:00.000Z", notify: true });
    await sql`insert into message (id,organization_id,conversation_id,direction,origin,status,created_at)
      values(${org + "-elo"},${org},${conversation},'out','ai','sent','2026-12-10 12:06:00')`;
    await sql`update conversation set handoff_at='2026-12-10 12:07:00', handoff_reason='cliente' where id=${conversation}`;
    expect((await listConversations(org, undefined, now, undefined, session))[0]?.sla?.since).toBe("2026-12-10T12:07:00.000Z");
    await sql`insert into message (id,organization_id,conversation_id,direction,origin,status,created_at,feedback_operator_id)
      values(${org + "-human"},${org},${conversation},'out','operator','read','2026-12-10 12:13:00',${operator})`;
    await sql`update conversation set handoff_at=null where id=${conversation}`;
    expect((await listConversations(org, undefined, now, undefined, session))[0]?.sla).toBeNull();
    const period = resolvePeriod({ from: "2026-12-10", to: "2026-12-10", timezone: "America/Sao_Paulo" });
    const report = await slaReport(session, period, "whatsapp");
    expect(report).toMatchObject({ human: 1, ai: 1, median: 360, aiMedian: 360, within: 1,
      ranking: [{ id: operator, median: 360, within: 1, total: 1 }],
      conversion: { onTime: { won: 1, total: 1 }, late: { won: 0, total: 0 } } });
    await sql`update conversation set archived=true where id=${conversation}`;
    expect((await sql`select kind from crm_sla_boundary where conversation_id=${conversation}`).map(r => r.kind).sort()).toEqual(["closed", "handoff"]);
    await sql`delete from settings_module where organization_id=${org} and module='sla'`;
    expect(await slaReport(session, period)).toBeNull();
    expect((await listConversations(org, undefined, now, undefined, session))[0]?.sla).toBeUndefined();
  } finally {
    await sql`delete from organization where id=${org}`;
    await sql`delete from "user" where id=${user}`;
    await sql.end();
  }
});
