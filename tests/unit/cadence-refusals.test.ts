import { randomUUID } from "node:crypto";
import { it, expect } from "vitest";
import { getSql } from "@/lib/db";
import {
  companyRefusals,
  refusalSchema,
} from "@/server/prospecting/cadence-refusals";

const refusal = {
  channel: "call",
  destination: "5511987654321",
  confirmed: true,
  refusal: null,
  evidence: "Ligação de 10/12",
};
it("exige destino, prova, canal e confirmação sem parâmetros extras", () => {
  expect(refusalSchema.safeParse(refusal).success).toBe(true);
  for (const patch of [
    { confirmed: false },
    { evidence: " " },
    { refusal: "x" },
    { admin: true },
    { channel: "telegram" },
    { destination: "" },
  ])
    expect(refusalSchema.safeParse({ ...refusal, ...patch }).success).toBe(
      false,
    );
});

const url = new URL(process.env.DATABASE_URL || "postgres://localhost/unused");
it.runIf(
  url.hostname === "127.0.0.1" && url.pathname === "/qa_prospect_cadence",
)(
  "interrompe respostas avulsas, preserva recusas e isola consentimentos",
  async () => {
    const sql = getSql(),
      org = randomUUID(),
      user = randomUUID(),
      owner = randomUUID(),
      id = randomUUID(),
      other = randomUUID();
    const session = { userId: user, role: "owner", organizationId: org };
    const check = async () =>
      (
        await sql`select crm_cadence_stop(c) reason from prospect_company c where organization_id=${org} and id=${id}`
      )[0]!.reason;
    await sql`insert into organization(id,name,slug) values(${org},'QA',${org}),(${other},'QA',${other})`;
    try {
      await sql`insert into "user"(id,name,email) values(${user},'QA',${user + "@example.test"})`;
      await sql`insert into member(id,user_id,organization_id,role) values(${owner},${user},${org},'owner')`;
      await sql`insert into settings_module(organization_id,module) values(${org},'prospecting')`;
      await sql`insert into prospect_company(id,organization_id,name,phone,email,cadence_owner,cadence_started_at) values(${id},${org},'QA','(11) 98765-4321','Teste@example.test',${owner},now()-interval '1 minute')`;
      await sql`insert into wa_marketing_permission(organization_id,phone,allowed,source) values(${other},'551187654321',false,'Outro')`;
      expect(await check()).toBeNull();
      await sql`insert into contact(id,organization_id,name,phone,wa_identity) values(${id},${org},'QA','551187654321','551187654321')`;
      await sql`insert into conversation(id,organization_id,contact_id,is_test,last_inbound_at) values(${id},${org},${id},true,now())`;
      const message = (body: string) =>
        sql`insert into message(id,organization_id,conversation_id,direction,text) values(${randomUUID()},${org},${id},'in',${body})`;
      await message("Não quero mais receber mensagens.");
      expect(await check()).toBeNull();
      await sql`update conversation set is_test=false where id=${id}`;
      await message("Como sair?");
      expect(await check()).toBe("Resposta recebida");
      await message("Não quero mais receber mensagens.");
      expect(await check()).toBe("Permissão revogada");
      const [wa] =
        await sql`select * from crm_cadence_refusals((select c from prospect_company c where c.id=${id}))`;
      expect(wa?.channel).toBe("whatsapp");
      await sql`update prospect_company set phone=null where id=${id}`;
      await sql`insert into crm_mailbox(id,organization_id,email,name,credentials,history_days) values(${id},${org},'qa@example.test','QA','{}',1)`;
      await sql`insert into crm_mail_thread(id,mailbox_id,subject) values(${id},${id},'QA')`;
      const mail = (body: string) =>
        sql`insert into crm_mail_message(id,thread_id,mailbox_id,sender,subject,body,recipients) values(${randomUUID()},${id},${id},'teste@example.test','QA',${body},'[]')`;
      await mail("Quero sair de férias");
      expect(await check()).toBe("Resposta recebida");
      await mail("SAIR!");
      await sql`delete from crm_mail_thread where id=${id}`;
      expect(await check()).toBe("Permissão revogada");
      await sql`update prospect_company set email=null,phone='(11) 98765-4321',whatsapp='5511912345678' where id=${id}`;
      const current = await companyRefusals(
        session,
        id,
        refusalSchema.parse(refusal),
      );
      const call = current.targets.find((t) => t.channel === "call")!;
      expect(call.refusal).toBeTruthy();
      const grant = refusalSchema.parse({
        ...refusal,
        refusal: call.refusal,
        evidence: "Novo aceite em 11/12",
      });
      await expect(
        companyRefusals({ ...session, role: "member" }, id, grant),
      ).rejects.toThrow("permissão");
      await expect(
        companyRefusals(session, id, {
          ...grant,
          destination: "5511999999999",
        }),
      ).rejects.toThrow("mudou");
      await companyRefusals(session, id, grant);
      expect(await check()).toBe("Revisar plano após novo consentimento");
      await expect(companyRefusals(session, id, grant)).rejects.toThrow(
        "mudou",
      );
      await sql`update prospect_company set cadence_started_at=clock_timestamp() where id=${id}`;
      expect(await check()).toBeNull();
    } finally {
      await sql`delete from organization where id in (${org},${other})`;
      await sql`delete from "user" where id=${user}`;
    }
  },
  45000,
);
