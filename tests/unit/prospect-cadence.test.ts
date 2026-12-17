import { cadenceReport } from "@/server/prospecting/company-report";
import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { cadenceChecks, cadenceSchema } from "@/lib/prospect-cadence";
import { cadencePlan } from "@/server/prospecting/cadence";
import { getSql } from "@/lib/db";

const initial = {
  revision: 0,
  owner: "seller",
  steps: [
    {
      due: "2027-01-01T15:00:00.000Z",
      channel: "whatsapp",
      action: "Revisar proposta",
      status: "planned",
    },
  ],
};
it("limita o plano e rejeita disparos, horários repetidos e etapas inválidas", () => {
  expect(cadenceSchema.safeParse(initial).success).toBe(true);
  for (const patch of [
    { steps: [...initial.steps, ...initial.steps] },
    { steps: Array(13).fill(initial.steps[0]) },
    { owner: " " },
    { revision: -1 },
    { send: true },
    { steps: [{ ...initial.steps[0], channel: "sms" }] },
  ])
    expect(cadenceSchema.safeParse({ ...initial, ...patch }).success).toBe(
      false,
    );
});
it("distingue destinos, revogação e revisão manual de ligação", () => {
  const company = {
    phone: "5511999999999",
    whatsapp: "5511999999999",
    waAllowed: true,
    email: "Teste@empresa.com",
    permissions: [
      { channel: "email", destination: "teste@empresa.com", allowed: true },
    ],
    discarded: false,
  };
  expect(cadenceChecks(company)).toMatchObject({
    whatsapp: { state: "registered" },
    email: { state: "registered" },
    call: { state: "manual" },
  });
  expect(
    cadenceChecks({
      ...company,
      waAllowed: false,
      email: "outro@empresa.com",
      phone: null,
    }),
  ).toMatchObject({
    whatsapp: { state: "blocked" },
    email: { state: "blocked" },
    call: { state: "blocked" },
  });
  expect(
    Object.values(cadenceChecks({ ...company, discarded: true })).every(
      (c) => c.state === "blocked",
    ),
  ).toBe(true);
});
const url = new URL(process.env.DATABASE_URL || "postgres://localhost/unused");
it.runIf(
  ["127.0.0.1", "localhost"].includes(url.hostname) &&
    url.pathname === "/qa_prospect_cadence",
)("isola equipes e impede sobrescrita concorrente no banco", async () => {
  const sql = getSql(),
    org = randomUUID(),
    user = randomUUID(),
    owner = randomUUID(),
    id = randomUUID(),
    other = randomUUID();
  await sql`insert into organization(id,name,slug) values(${org},'QA',${org}),(${other},'Outra',${other})`;
  try {
    await sql`insert into "user"(id,name,email) values(${user},'QA',${user + "@example.org"})`;
    await sql`insert into member(id,user_id,organization_id,role) values(${owner},${user},${org},'owner')`;
    await sql`insert into prospect_company(id,organization_id,name) values(${id},${org},'Empresa')`;
    const update = cadenceSchema.parse({ ...initial, owner });
    await expect(cadencePlan(other, id, update)).rejects.toThrow(
      "Empresa não encontrada",
    );
    await expect(
      cadencePlan(org, id, { ...update, owner: randomUUID() }),
    ).rejects.toThrow("responsável");
    await expect(cadencePlan(org, id, update, randomUUID())).rejects.toThrow(
      "responsável",
    );
    const results = await Promise.allSettled([
      cadencePlan(org, id, update),
      cadencePlan(org, id, update),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await cadencePlan(org, id)).toMatchObject({
      ...update,
      revision: 1,
    });
    await sql`insert into contact(id,organization_id,name,wa_identity) values(${id},${org},'Teste',${id})`;
    await sql`insert into conversation(id,organization_id,contact_id,last_inbound_at) values(${id},${org},${id},now()-interval '1 day')`;
    await sql`update prospect_company set contact_id=${id},phone='(11) 99999-1111' where id=${id}`;
    await sql`insert into wa_marketing_permission(organization_id,phone,allowed,source) values(${other},'5511999991111',false,'teste')`;
    expect((await cadencePlan(org, id)).stop).toBeNull();
    expect((await cadenceReport(org))[0]).toMatchObject({
      open: 1,
      answers: 0,
    });
    await sql`update conversation set last_inbound_at=now() where id=${id}`;
    expect((await cadencePlan(org, id)).stop).toBe("Resposta recebida");
    await expect(
      cadencePlan(org, id, { ...update, revision: 1 }),
    ).rejects.toThrow("interrompida");
    await sql`update conversation set is_test=true where id=${id}`;
    expect((await cadencePlan(org, id)).stop).toBeNull();
    await sql`insert into prospect_cadence_execution(id,organization_id,company_id,started_at,due,channel,actor) select id,organization_id,id,cadence_started_at,now(),'whatsapp',${user} from prospect_company where id=${id}`;
    await sql`insert into wa_campaign(id,organization_id,name,spec) values(${id},${org},'Teste','{}')`;
    await sql`insert into wa_campaign_job(id,organization_id,campaign_id,phone,name,step,due,replied,prospect_cadence) values(${id},${org},${id},'5511999991111','Teste',1,now(),now(),true)`;
    expect((await cadencePlan(org,id)).stop).toBe("Resposta recebida");
    await sql`delete from wa_campaign where id=${id}`;
    expect((await cadencePlan(org,id)).stop).toBeNull();
    await sql`insert into crm_mailbox(id,organization_id,email,name,credentials,history_days) values(${id},${org},'qa@example.test','QA','{}',1)`;
    await sql`insert into crm_mail_thread(id,mailbox_id,subject,prospect_id) values(${id},${id},'Teste',${id})`;
    await sql`insert into crm_mail_message(id,thread_id,mailbox_id,sender,subject,body,recipients) values(${id},${id},${id},'qa@example.test','QA','Teste','[]')`;
    expect((await cadenceReport(org))[0]).toMatchObject({
      open: 0,
      answers: 1,
    });
    await sql`insert into wa_marketing_permission(organization_id,phone,allowed,source) values(${org},'5511999991111',false,'teste')`;
    expect((await cadenceReport(org))[0]).toMatchObject({
      answers: 0,
      revoked: 1,
    });
    await sql`insert into sales_funnel(id,organization_id,name) values(${id},${org},'Teste')`;
    await sql`insert into pipeline_stage(id,organization_id,name,position,kind,funnel_id) values(${id},${org},'Ganha',1,'won',${id})`;
    await sql`insert into lead(id,organization_id,contact_id,stage_id) values(${id},${org},${id},${id})`;
    await sql`update prospect_company set lead_id=${id} where id=${id}`;
    expect((await cadenceReport(org))[0]).toMatchObject({wins:1,revoked:0});
    expect(await cadenceReport(other)).toEqual([]);
    expect(
      await cadencePlan(org, id, { ...update, revision: 1, steps: [] }),
    ).toMatchObject({ owner: null, steps: [], revision: 2 });
  } finally {
    await sql`delete from organization where id in (${org},${other})`;
    await sql`delete from "user" where id=${user}`;
  }
});
