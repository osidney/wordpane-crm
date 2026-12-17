import { changeBudget, history } from "@/server/prospecting/cadence-budget";
import { it, expect, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import { execute, execution } from "@/server/prospecting/cadence-execute";
import { canDispatchCadence } from "@/server/prospecting/cadence-dispatch";
vi.mock("@/server/campaigns/service", () => ({
  enabled: async () => true,
  senders: async () => [{ id: "uaz:qa", name: "Número local" }],
  senderRef: async () => "qa",
  validateContent: async () => {},
  candidates: async (
    _org: unknown,
    _sender: unknown,
    _segment: unknown,
    ids: string[],
  ) => [
    {
      id: ids[0],
      allowed: true,
      name: "Empresa local",
      phone: "5511912345678",
      lead: null,
      conversation: null,
    },
  ],
}));
const call = {
  confirmed: true,
  destination: "5511912345678",
  revision: 0,
  channel: "call",
};
it("exige confirmação e não aceita parâmetros extras", () => {
  expect(execution.safeParse(call).success).toBe(true);
  expect(execution.safeParse({ ...call, confirmed: false }).success).toBe(
    false,
  );
  expect(execution.safeParse({ ...call, auto: true }).success).toBe(false);
});
const url = new URL(process.env.DATABASE_URL || "postgres://localhost/test");
it.runIf(url.hostname === "127.0.0.1" && url.pathname === "/qa_assist")(
  "registra uma única solicitação por etapa, confere autorização antes de despachar e isola equipes",
  async () => {
    const sql = getSql(),
      org = randomUUID(),
      user = randomUUID(),
      owner = randomUUID(),
      id = randomUUID(),
      box = randomUUID();
    const s = { role: "owner", userId: user, organizationId: org };
    const mail = "lead@example.test";
    const steps = ["email", "call"].map((channel, i) => ({
      action: "Revisar",
      channel,
      due: new Date(Date.now() + i * 10000).toISOString(),
      status: "planned",
    }));
    await sql`insert into organization(id,name,slug) values(${org},'QA',${org})`;
    try {
      await sql`insert into "user"(id,name,email) values(${user},'QA',${user + "@example.test"})`;
      await sql`insert into member(id,user_id,organization_id,role) values(${owner},${user},${org},'owner')`;
      await sql`insert into settings_module(organization_id,module) values(${org},'prospecting'),(${org},'mailbox')`;
      await sql`insert into prospect_company(id,organization_id,name,cadence_owner,cadence_started_at,cadence_steps,phone,email,permissions) values(${id},${org},'Empresa',${owner},now(),${JSON.stringify(steps)}::text::jsonb,${call.destination},${mail},${JSON.stringify([{ channel: "email", destination: mail, allowed: true }])}::text::jsonb)`;
      await sql`insert into crm_mailbox(id,organization_id,email,name,credentials,history_days) values(${box},${org},'qa@example.test','QA','{}',1)`;
      const cmd = execution.parse({
        ...call,
        channel: "email",
        sender: box,
        subject: "Revisar",
        body: "Teste",
        destination: mail,
      });
      await expect(
        execute(s, id, { ...cmd, destination: "different@example.org" }),
      ).rejects.toThrow();
      const results = await Promise.allSettled([
        execute(s, id, cmd),
        execute(s, id, cmd),
      ]);
      expect(results.filter((v) => v.status === "fulfilled")).toHaveLength(1);
      const rejected = results.find((v) => v.status === "rejected");
      expect(rejected?.reason.message).toMatch(/plano|etapa|destino/i);
      const rows =
        await sql`select id from crm_mail_message where mailbox_id=${box} and prospect_cadence and state='queued'`;
      expect(rows).toHaveLength(1);
      const mid = rows[0]!.id;
      expect((await history(s, id, 1)).items[0]?.delivery).toBe("queued");
      expect(await canDispatchCadence(org, mid, "email", mail)).toBe(true);
      expect(await canDispatchCadence("other", mid, "email", mail)).toBe(false);
      await sql`update prospect_company set permissions='[]' where id=${id}`;
      expect(await canDispatchCadence(org, mid, "email", mail)).toBe(false);
      const phone = execution.parse({ ...call, revision: 1 });
      expect(await execute(s, id, phone)).toEqual({
        phone: "+" + call.destination,
      });
      await expect(execute(s, id, phone)).rejects.toThrow("já foi encaminhada");
      const contact = randomUUID();
      await sql`insert into contact(id,organization_id,wa_identity,name,phone) values(${contact},${org},${contact},'Empresa',${call.destination})`;
      const waStep = [
        {
          channel: "whatsapp",
          status: "planned",
          action: "Contato",
          due: new Date().toISOString(),
        },
      ];
      await sql`update prospect_company set contact_id=${contact},cadence_steps=${JSON.stringify(waStep)}::text::jsonb,cadence_started_at=now(),cadence_revision=2 where id=${id}`;
      const whatsapp = execution.parse({
        ...call,
        revision: 2,
        channel: "whatsapp",
        sender: "uaz:qa",
        body: "Mensagem de teste",
        template: "",
        variables: [],
      });
      await expect(execute(s, id, whatsapp)).rejects.toThrow("Sem autorização");
      await sql`insert into wa_marketing_permission(organization_id,phone,source,allowed) values(${org},${call.destination},'teste',true)`;
      expect(await execute(s, id, whatsapp)).toMatchObject({ queued: true });
      const [job] =
        await sql`select campaign_id from wa_campaign_job where organization_id=${org} and prospect_cadence`;
      expect(
        await canDispatchCadence(
          org,
          job!.campaign_id,
          "whatsapp",
          call.destination,
        ),
      ).toBe(true);
      const rates = { revision: 0, whatsapp: 5, call: 0, email: 3, ceiling: 10 };
      await expect(changeBudget({...s,role:"member"},rates)).rejects.toThrow("administração");
      await changeBudget(s,rates);
      await expect(changeBudget(s,rates)).rejects.toThrow("mudaram");
      expect(await canDispatchCadence(org,job!.campaign_id,"whatsapp",call.destination)).toBe(false);
      await sql`update wa_campaign_job set state='sent' where campaign_id=${job!.campaign_id}`;
      expect((await history(s,id,1)).items[0]?.delivery).toBe("sent");
      await sql`update wa_marketing_permission set allowed=false where organization_id=${org}`;
      expect(
        await canDispatchCadence(
          org,
          job!.campaign_id,
          "whatsapp",
          call.destination,
        ),
      ).toBe(false);
    } finally {
      await sql`delete from organization where id=${org}`;
      await sql`delete from "user" where id=${user}`;
    }
  },
);

import { checkAmount, budgetSchema } from "@/server/prospecting/cadence-budget";
it("distingue preço desconhecido, tarifa zero, limites e reservas acumuladas", () => {
  expect(checkAmount(null, 100, 1, null)).toBeNull();
  expect(checkAmount(0, 0, 0, 0)).toBeNull();
  expect(checkAmount(0, 0, 0, null)).toContain("tarifa");
  expect(checkAmount(100, 90, 1, 10)).toContain("sem preço");
  expect(checkAmount(100, 90, 0, 10)).toBeNull();
  expect(checkAmount(100, 90, 0, 11)).toContain("limite");
  for (const ceiling of [-1, 1.1, Infinity, "0"])
    expect(
      budgetSchema.safeParse({
        revision: 0,
        whatsapp: null,
        email: 0,
        call: 1,
        ceiling,
      }).success,
    ).toBe(false);
});
