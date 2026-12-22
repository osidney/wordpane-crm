import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { outreachEvents } from "@/server/agenda/outreach-events";
import { getSql } from "@/lib/db";
import type { UnifiedInput } from "@/server/agenda/unified-types";
import { presets } from "@/lib/auth/crm-access";

const org = randomUUID(),
  user = randomUUID(),
  memberId = randomUUID();
const input: UnifiedInput = {
  org,
  viewer: { organizationId: org, role: "owner", userId: user },
  team: true,
  memberId,
  modules: new Set(["prospecting", "feedback", "followup", "tasks", "sla"]),
  timezone: "America/Sao_Paulo",
  start: new Date("2040-05-01T03:00:00Z"),
  end: new Date("2040-05-02T03:00:00Z"),
};

it("isola a organização e respeita acesso à prospecção e à caixa de entrada", async () => {
  expect(await outreachEvents({ ...input, org: randomUUID() })).toEqual([]);
  expect(
    await outreachEvents({
      ...input,
      viewer: {
        ...input.viewer,
        role: "member",
        access: { memberId, policy: presets.Financeiro!, confidential: false },
      },
    }),
  ).toEqual([]);
});

it.skipIf(process.env.AGENDA_OUTREACH_DATABASE_QA !== "1")(
  "projeta cadência, retorno e abordagem sem executar ações e respeita datas, módulos e responsáveis",
  async () => {
    expect(new URL(process.env.DATABASE_URL!).hostname).toBe("127.0.0.1");
    const pg = getSql(),
      company = randomUUID(),
      id = randomUUID(),
      due = input.start.toISOString();
    try {
      await pg`insert into organization(id,name) values(${org},'Agenda QA')`;
      await pg`insert into "user"(id,name,email) values(${user},'QA',${user + "@example.invalid"})`;
      await pg`insert into member(id,user_id,organization_id) values(${memberId},${user},${org})`;
      await pg`insert into settings_module(organization_id,module) values (${org},'sla')`;
      await pg`insert into prospect_company(id,name,organization_id,cadence_started_at,cadence_steps) values(${company},'Teste',${org},now(),${pg.json([due, "2040-05-01T05:00:00Z", input.end.toISOString()].map((due, i) => ({ channel: i === 0 ? "call" : "email", action: "Revisar", status: "planned", due })))}::jsonb)`;
      await pg`insert into prospect_outreach(id,company_id,organization_id,service,state,mode,due,owner_id) values(${randomUUID()},${company},${org},'Serviço','deferred','task',${due},${memberId})`;
      await pg`insert into contact(id,organization_id,name,wa_identity) values(${id},${org},'Teste',${id})`;
      await pg`insert into conversation(id,organization_id,contact_id) values(${id},${org},${id})`;
      await pg`insert into conversation_return(organization_id,conversation_id,user_id,due) values(${org},${id},${user},${due})`;
      await pg`insert into followup_run(organization_id,conversation_id,title,due_at,steps,connection_key) values(${org},${id},'Contato',${due},'[{"mode":"task"}]','teste')`;
      const entries = await outreachEvents(input);
      expect(entries.map((e) => e.kind).sort()).toEqual([
        "call",
        "followup",
        "outreach",
        "outreach",
        "return",
      ]);
      expect(entries.find((e) => e.kind === "call")).toMatchObject({
        time: "00:00",
        automatic: false,
      });
      expect(
        entries.find((e) => e.status === "Depende da etapa anterior"),
      ).toBeDefined();
      expect(
        (await outreachEvents({ ...input, team: false }))
          .map((e) => e.kind)
          .sort(),
      ).toEqual(["outreach", "return"]);
      expect(
        (await outreachEvents({ ...input, modules: new Set() })).map(
          (e) => e.kind,
        ),
      ).toEqual(["return"]);
    } finally {
      await pg`delete from organization where id=${org}`;
      await pg`delete from "user" where id=${user}`;
    }
  },
);
