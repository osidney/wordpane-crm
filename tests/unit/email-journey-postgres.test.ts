import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { getSql } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { newJourney } from "@/lib/email-marketing/journey";
import { journeyData, mutateJourney, processJourneys } from "@/server/email-marketing/journey";
import { processEmailMarketing } from "@/server/email-marketing/worker";
import { pauseEmailMarketing } from "@/server/email-marketing/module";
import { sendEmail } from "@/server/email-marketing/sender";
import { setConsent, suppress } from "@/server/email-marketing/audience";

// O banco de homologação precisa estar migrado. O teste nunca inicia o transportador.
vi.mock("@/server/mail/smtp", () => ({
  smtpSettings: async () => ({ enabled: true, fromEmail: "equipe@example.org" }),
}));
vi.mock("@/server/email-marketing/sender", async (actual) => ({
  ...(await actual<typeof import("@/server/email-marketing/sender")>()),
  sendEmail: vi.fn(async () => true),
}));
const url = new URL(process.env.DATABASE_URL || "postgres://localhost/unused");
const enabled =
  process.env.CRM_JOURNEYS_POSTGRES_TEST === "1" &&
  ["localhost", "127.0.0.1"].includes(url.hostname) &&
  /^\/(marketing|qa_email_\w+)$/.test(url.pathname);
describe.runIf(enabled)("Jornadas sobre os dados nativos do CRM", () => {
  const org = randomUUID(),
    user = randomUUID(),
    member = randomUUID(),
    stage = randomUUID();
  const session = { organizationId: org, userId: user, role: "owner" };
  const tag = randomUUID(),
    follow = randomUUID(),
    templateId = randomUUID(),
    deal = randomUUID();
  const clicked = randomUUID(),
    skipped = randomUUID(),
    optedOut = randomUUID(),
    blocked = randomUUID(),
    ambiguous = randomUUID();
  const address = (id: string) => id + "@example.org";
  const link = "https://example.org/assinar";
  afterAll(async () => {
    const sql = getSql();
    await sql`delete from organization where id=${org}`;
    await sql`delete from "user" where id=${user}`;
    await sql.end();
  });
  it("gera envios e tarefas uma vez, pausa, ignora descadastros e respeita negócios distintos", async () => {
    const db = getSql();
    await db`insert into organization(id,name,slug) values(${org},'Jornadas',${org})`;
    await db`insert into "user"(id,name,email) values(${user},'Equipe',${address(user)})`;
    await db`insert into member(id,user_id,organization_id,role) values(${member},${user},${org},'owner')`;
    await db`insert into settings_module(organization_id,module) values(${org},'tasks'),(${org},'email_marketing') on conflict do nothing`;
    await db`insert into crm_label(id,organization_id,name,category,color) values
      (${tag},${org},'Interesse','Teste',1),(${follow},${org},'Retomar','Teste',2)`;
    const blocks = [
      { type: "button", text: "Assinar", href: link, color: "#084423", radius: 8, align: "center" },
    ];
    await db`insert into email_marketing_templates(id,organization_id,name,kind,blocks,created_by)
      values(${templateId},${org},'Teste','template',${db.json(blocks)},${user})`;
    await db`insert into email_marketing_settings(organization_id,sender,from_email,daily_limit,interval_days,enabled)
      values(${org},'QA','equipe@example.org',50,1,true)`;
    await db`insert into pipeline_stage(id,organization_id,name,position,kind) values(${stage},${org},'Proposta',1,'open')`;
    const expired = randomUUID(),
      lateExpiry = randomUUID();
    const people = [clicked, skipped, optedOut, blocked, ambiguous, expired, lateExpiry];
    for (const [i, id] of people.entries()) {
      const contact = db.json(encryptSecret(JSON.stringify({ email: address(id) })));
      await db`insert into contact(organization_id,id,name,wa_identity,directory_profile)
        values(${org},${id},'Teste',${"551100000000" + i},${contact})`;
      if (id !== blocked)
        await setConsent(org, user, {
          op: "grant",
          contactId: id,
          email: address(id),
          evidence: { date: "2025-01-01", source: "Autorização de teste", confirmed: true },
        });
    }
    await db`insert into lead(id,organization_id,contact_id,stage_id,service_name,deal_owner_id,is_primary)
      values(${deal},${org},${clicked},${stage},'Clube',${member},true),
      (${randomUUID()},${org},${clicked},${stage},'Outro',${member},false),
      (${randomUUID()},${org},${ambiguous},${stage},'Clube',${member},true),
      (${randomUUID()},${org},${ambiguous},${stage},'Clube',${member},false)`;
    const config = {
      ...newJourney(),
      tag,
      follow,
      templateId,
      subject: "Boas-vindas",
      tracked: link,
      assignee: "deal",
      service: "Clube",
    };
    const saved = await mutateJourney(session, { op: "save", name: "Fluxo QA", config });
    if (!("id" in saved)) throw new Error("Criação falhou");
    const { id } = saved;
    const trigger = (contact: string, add: boolean) =>
      db`select crm_apply_label(${org},${contact},${tag},${add},'qa')`;
    await trigger(clicked, true);
    expect((await journeyData(org)).history).toHaveLength(0);
    expect(await mutateJourney(session, { op: "toggle", id, revision: 1, active: true })).toEqual({ id });
    await trigger(clicked, false);
    // Uma instalação ausente também bloqueia o gatilho e a fila se restar um fluxo ativo.
    const reinstall = () =>
      db`insert into settings_module(organization_id,module) values(${org},'email_marketing')`;
    await db`delete from settings_module where organization_id=${org} and module='email_marketing'`;
    await trigger(clicked, true);
    expect((await journeyData(org)).history).toHaveLength(0);
    await trigger(clicked, false);
    await reinstall();
    for (const contact of people) await trigger(contact, true);
    await trigger(clicked, false);
    await trigger(clicked, true);
    expect((await journeyData(org)).history).toHaveLength(people.length);
    const expire = (contact: string) => db`update crm_contact_label set expires_at=now()-interval '1 minute'
      where organization_id=${org} and contact_id=${contact} and label_id=${tag}`;
    await expire(expired);
    const jobs = () => db`select * from email_marketing_jobs where organization_id=${org}`;
    expect(await mutateJourney(session, { op: "toggle", id, revision: 2, active: false })).toEqual({ id });
    await processJourneys(org);
    expect(await jobs()).toHaveLength(0);
    await mutateJourney(session, { op: "toggle", id, revision: 3, active: true });
    await Promise.all([processJourneys(org), processJourneys(org)]);
    const queued = await jobs();
    expect(queued).toHaveLength(5);
    expect(queued.some((j) => [blocked, expired].includes(j.contact_id))).toBe(false);

    await db.begin(async (tx) => {
      await tx`delete from settings_module where organization_id=${org} and module='email_marketing'`;
      await pauseEmailMarketing(tx, org);
    });
    expect((await journeyData(org)).flows[0]).toMatchObject({ active: false, revision: 5 });
    expect(await mutateJourney(session, { op: "toggle", id, revision: 5, active: true }))
      .toMatchObject({ status: 403 });
    await reinstall();
    await db`update email_marketing_settings set enabled=true where organization_id=${org}`;
    await processEmailMarketing(org);
    expect(sendEmail).not.toHaveBeenCalled();
    expect((await jobs()).filter((j) => j.state === "pending")).toHaveLength(5);
    expect((await journeyData(org)).history.filter((r) => r.state === "waiting")).toHaveLength(5);
    expect(await mutateJourney(session, { op: "toggle", id, revision: 5, active: true })).toEqual({ id });
    await expire(lateExpiry);
    await db`update email_marketing_settings set from_email='novo@example.org' where organization_id=${org}`;
    await processEmailMarketing(org);
    expect(sendEmail).not.toHaveBeenCalled();
    expect((await journeyData(org)).flows[0]).toMatchObject({ active: false, revision: 7 });
    expect(await mutateJourney(session, { op: "toggle", id, revision: 7, active: true })).toMatchObject({
      status: 422,
    });
    await db`update email_marketing_settings set from_email='equipe@example.org' where organization_id=${org}`;
    expect(await mutateJourney(session, { op: "toggle", id, revision: 7, active: true })).toEqual({ id });
    await processEmailMarketing(org);
    expect(sendEmail).toHaveBeenCalledTimes(4);
    expect((await jobs()).find((j) => j.contact_id === lateExpiry)).toMatchObject({ state: "skipped" });
    await db`update email_marketing_jobs set sent_at=now()-interval '3 days' where organization_id=${org} and state='sent'`;
    await db`insert into email_marketing_clicks(organization_id,job_id,url,clicked_at)
      select organization_id,id,case when contact_id=${skipped} then 'https://example.org/other' else ${link} end,
      now()-interval '60 hours' from email_marketing_jobs where organization_id=${org}`;
    await db`insert into email_marketing_clicks(organization_id,job_id,url)
      select organization_id,id,${link} from email_marketing_jobs where organization_id=${org} and contact_id=${skipped}`;
    await suppress(org, address(optedOut), "unsubscribe");
    await db`update email_marketing_journey_runs set next_at=now() where organization_id=${org}`;
    await Promise.all([processJourneys(org), processJourneys(org)]);
    expect((await journeyData(org)).history.filter((h) => h.state === "done")).toHaveLength(3);
    const tasks = await db`select title,links,assignee_id,due_at from crm_task where organization_id=${org}`;
    expect(tasks).toHaveLength(2);
    expect(tasks.every((t) => t.assignee_id === member && t.due_at)).toBe(true);
    expect(tasks.map((t) => t.links)).toContainEqual([
      { kind: "contact", id: clicked },
      { kind: "lead", id: deal },
    ]);
    expect(tasks.map((t) => t.links)).toContainEqual([{ kind: "contact", id: ambiguous }]);
    const tagged =
      await db`select contact_id from crm_contact_label where organization_id=${org} and label_id=${follow}`;
    expect(tagged.map((t) => t.contact_id)).toEqual([skipped]);
  }, 30000);
});
