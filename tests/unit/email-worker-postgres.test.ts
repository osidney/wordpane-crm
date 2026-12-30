import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getSql } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { blankSpec, type Spec } from "@/lib/email-marketing/campaign";
import { saveList, setConsent, suppress } from "@/server/email-marketing/audience";
import { control, launch, review, saveDraft, selectWinner } from "@/server/email-marketing/queue";
import { processEmailMarketing } from "@/server/email-marketing/worker";
import { campaigns, reports, sampleStats } from "@/server/email-marketing/reports";
import { sendEmail } from "@/server/email-marketing/sender";

// Banco local migrado. Nenhum transporte externo é construído.
vi.mock("@/server/mail/smtp", () => ({
  smtpSettings: async () => ({ enabled: true, fromEmail: "equipe@example.test" }),
}));
vi.mock("@/server/email-marketing/sender", async (actual) => ({
  ...(await actual<typeof import("@/server/email-marketing/sender")>()),
  sendEmail: vi.fn(async () => true),
}));
const url = new URL(process.env.DATABASE_URL || "postgres://localhost/unused");
const enabled =
  process.env.CRM_EMAIL_WORKER_POSTGRES_TEST === "1" &&
  ["localhost", "127.0.0.1"].includes(url.hostname) &&
  /^\/(marketing|qa_email_\w+)$/.test(url.pathname);

describe.runIf(enabled)("Fila de e-mail com contatos e negociações reais do PostgreSQL de testes", () => {
  const org = randomUUID(),
    user = randomUUID(),
    member = randomUUID(),
    stage = randomUUID();
  const link = "https://example.test/detalhes";
  const contacts = Array.from({ length: 11 }, () => randomUUID());
  const address = (id: string) => id + "@example.test";
  let base: Spec;
  beforeAll(async () => {
    const db = getSql();
    await db`insert into organization(id,name,slug) values(${org},'Fila',${org})`;
    await db`insert into "user"(id,name,email) values(${user},'Equipe',${address(user)})`;
    await db`insert into member(id,user_id,organization_id,role) values(${member},${user},${org},'owner')`;
    await db`insert into settings_module(organization_id,module) values(${org},'campaigns') on conflict do nothing`;
    await db`insert into email_marketing_settings(organization_id,sender,from_email,daily_limit,interval_days,enabled)
      values(${org},'QA','equipe@example.test',1000,0,true)`;
    await db`insert into pipeline_stage(id,organization_id,name,position,kind) values(${stage},${org},'Ganha',1,'won')`;
    for (const [index, id] of contacts.entries()) {
      const profile = db.json(encryptSecret(JSON.stringify({ email: address(id) })));
      await db`insert into contact(organization_id,id,name,wa_identity,directory_profile)
        values(${org},${id},'Teste',${"5511000000" + index},${profile})`;
      await setConsent(org, user, {
        op: "grant",
        contactId: id,
        email: address(id),
        evidence: { date: "2025-01-01", source: "Autorização de teste", confirmed: true },
      });
    }
    const { id } = await saveList(org, user, { op: "save", name: "QA", filter: { match: "all", rules: [] } });
    base = {
      ...blankSpec("Campanha QA", [
        { type: "button", text: "Saiba mais", href: link, color: "#084423", radius: 8, align: "center" },
      ]),
      listId: id,
      subjects: ["Assunto A", "Assunto B", "Assunto C"],
    };
  });
  afterAll(async () => {
    const db = getSql();
    await db`delete from organization where id=${org}`;
    await db`delete from "user" where id=${user}`;
    await db.end();
  });

  it("revalida o público, pausa antes do envio, evita repetições e atribui a venda à última campanha elegível", async () => {
    const db = getSql(),
      mock = vi.mocked(sendEmail);
    expect(vi.isMockFunction(sendEmail)).toBe(true);
    const draft = await saveDraft(org, user, base);
    const make = async () => {
      const { summary } = await review(org, base);
      expect(summary.errors).toEqual([]);
      return summary.token;
    };
    const stale = await make();
    await suppress(org, address(contacts[10]!), "unsubscribe");
    const submit = (token: string) => launch(org, user, draft.id, draft.revision, base, token, null);
    await expect(submit(stale)).rejects.toThrow();
    const token = await make();
    const launches = await Promise.allSettled([submit(token), submit(token)]);
    expect(launches.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await control(org, user, draft.id, "pause");
    await processEmailMarketing(org);
    expect(mock).not.toHaveBeenCalled();
    await suppress(org, address(contacts[9]!), "unsubscribe");
    await control(org, user, draft.id, "resume");
    await Promise.all([processEmailMarketing(org), processEmailMarketing(org)]);
    expect(mock).toHaveBeenCalledTimes(9);
    const addresses = mock.mock.calls.map((args) => args[2].email).sort();
    expect(addresses).toEqual(contacts.slice(0, 9).map(address).sort());
    expect((await campaigns(org)).find((c) => c.id === draft.id)?.state).toBe("completed");
    const copy = await control(org, user, draft.id, "duplicate");
    const [row] =
      await db`select spec,revision from email_marketing_campaigns where id=${copy.id} and organization_id=${org}`;
    expect(row!.revision).toBe(1);
    const second = row!.spec as Spec;
    await launch(org, user, copy.id, row!.revision, second, (await review(org, second)).summary.token, null);
    await processEmailMarketing(org);
    expect(mock).toHaveBeenCalledTimes(18);
    const who = contacts[0]!;
    await db`update email_marketing_jobs set sent_at=now()-interval '10 days'
      where organization_id=${org} and contact_id=${who}`;
    async function click(campaign: string, days: number) {
      await db`insert into email_marketing_clicks(organization_id,job_id,url,clicked_at)
        select organization_id,id,${link},now()-${days}::int*interval '1 day' from email_marketing_jobs
        where organization_id=${org} and contact_id=${who} and campaign_id=${campaign}`;
    }
    const deal = randomUUID();
    await db`insert into lead(id,organization_id,contact_id,stage_id,amount_cents,service_name)
      values(${deal},${org},${who},${stage},19000,'Café')`;
    await db`insert into lead_stage_event(id,organization_id,lead_id,contact_id,to_stage_id,to_stage_name,to_stage_kind,occurred_at)
      values(${randomUUID()},${org},${deal},${who},${stage},'Ganha','won',now()-interval '1 day')`;
    await click(draft.id, 9);
    expect((await reports(org, true)).items.flatMap((i) => i.sales)).toHaveLength(0);
    await click(draft.id, 4);
    await click(copy.id, 2);
    await click(copy.id, 2);
    await click(draft.id, 0);
    const results = await reports(org, true);
    expect(results.items.flatMap((i) => i.sales)).toMatchObject([
      { campaignId: copy.id, leadId: deal, cents: 19000 },
    ]);
    expect(results.items.find((i) => i.campaign.id === copy.id)?.links[0]?.clicks).toBe(1);
    expect((await reports(org, false)).items.flatMap((i) => i.sales)).toHaveLength(0);
  }, 30000);

  it("divide o A/B/C, aguarda a decisão na amostra pequena e envia o restante somente uma vez", async () => {
    const db = getSql(),
      mock = vi.mocked(sendEmail);
    mock.mockClear();
    const spec: Spec = { ...base, mode: "subject", split: 50 };
    const { id, revision } = await saveDraft(org, user, spec);
    const { summary } = await review(org, spec);
    await launch(org, user, id, revision, spec, summary.token, null);
    await processEmailMarketing(org);
    const subjects = mock.mock.calls.map((call) => call[3].subject).sort();
    expect(subjects).toEqual(spec.subjects);
    const counts = await sampleStats(org, id, new Date(), true);
    expect(counts.map((s) => s.accepted)).toEqual([1, 1, 1]);
    const state = async () => (await campaigns(org)).find((c) => c.id === id);
    expect((await state())?.decisionAt).toBeTruthy();
    await db`update email_marketing_campaigns set decision_at=now()-interval '1 second' where organization_id=${org} and id=${id}`;
    await processEmailMarketing(org);
    expect((await state())?.state).toBe("review");
    await selectWinner(org, id, 1);
    await expect(selectWinner(org, id, 0)).rejects.toThrow();
    await processEmailMarketing(org);
    await processEmailMarketing(org);
    expect((await state())?.state).toBe("completed");
    expect(mock.mock.calls.slice(3).every((args) => args[3].subject === "Assunto B")).toBe(true);
    expect(new Set(mock.mock.calls.map((args) => args[2].email)).size).toBe(mock.mock.calls.length);
    expect(mock.mock.calls.length).toBe(summary.count);
  }, 30000);

  it("seleciona a vencedora de uma amostra suficiente e ignora cliques após o término", async () => {
    const db = getSql();
    const spec: Spec = { ...base, mode: "subject", split: 50 };
    const { id } = await saveDraft(org, user, spec);
    await db`update email_marketing_campaigns set state='testing',decision_at=now()-interval '2 hours',
      sender='{"fromEmail":"equipe@example.test"}'::jsonb
      where organization_id=${org} and id=${id}`;
    // Amostra já enviada, sem consultar qualquer provedor. A ganha em cliques tardios e C no prazo.
    await db`insert into email_marketing_jobs(organization_id,campaign_id,contact_id,email,name,state,variant,sample,sent_at,clicked_at)
      select ${org},${id},${contacts[0]!},n::text||'@example.test','Teste','sent',n%3,true,now()-interval '1 day',
        case n%3 when 0 then now() when 2 then now()-interval '4 hours' else null end
      from generate_series(1,300) n`;
    await db`insert into email_marketing_jobs(organization_id,campaign_id,contact_id,email,name,state,variant,sample)
      values(${org},${id},${contacts[0]!},${address(contacts[0]!)},'Teste','held',0,false)`;
    await processEmailMarketing(org, 0);
    const [row] =
      await db`select state,variant from email_marketing_jobs where organization_id=${org} and campaign_id=${id} and not sample`;
    expect(row).toMatchObject({ state: "pending", variant: 2 });
    await processEmailMarketing(org);
  });

  it("pausa ao trocar o remetente e avança pelo lote mesmo com múltiplos contatos no intervalo mínimo", async () => {
    const db = getSql(),
      mock = vi.mocked(sendEmail);
    mock.mockClear();
    const { id, revision } = await saveDraft(org, user, base);
    const { summary } = await review(org, base);
    await launch(org, user, id, revision, base, summary.token, null);
    await db`update email_marketing_settings set from_email='outro@example.test' where organization_id=${org}`;
    await processEmailMarketing(org);
    expect((await campaigns(org)).find((c) => c.id === id)?.state).toBe("paused");
    expect(mock).not.toHaveBeenCalled();
    const pending =
      await db`select detail from email_marketing_jobs where organization_id=${org} and campaign_id=${id} and state='pending'`;
    expect(pending).toHaveLength(summary.count);
    expect(pending.every((row) => row.detail.includes("remetente"))).toBe(true);
    await db`update email_marketing_settings set from_email='equipe@example.test',interval_days=1 where organization_id=${org}`;
    // Uma campanha anterior de teste cobre todos, menos o último da nova fila.
    const last = contacts[0]!;
    await db`update email_marketing_jobs set sent_at=now()-interval '3 days'
      where organization_id=${org} and email=${address(last)} and state='sent'`;
    await db`update email_marketing_jobs set created_at=now()+interval '1 second'
      where organization_id=${org} and campaign_id=${id} and contact_id=${last}`;
    const older = await saveDraft(org, user, base);
    await db`update email_marketing_campaigns set state='completed' where organization_id=${org} and id=${older.id}`;
    await db`insert into email_marketing_jobs(organization_id,campaign_id,contact_id,email,name,state,variant,sent_at)
      select organization_id,${older.id},contact_id,email,name,'sent',0,now() from email_marketing_jobs
      where organization_id=${org} and campaign_id=${id} and contact_id<>${last}`;
    await control(org, user, id, "resume");
    await processEmailMarketing(org);
    expect(mock.mock.calls.map((call) => call[2].email)).toEqual([address(last)]);
    expect((await campaigns(org)).find((c) => c.id === id)?.state).toBe("completed");
  });
});
