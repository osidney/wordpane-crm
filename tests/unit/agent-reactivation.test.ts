import { expect, it } from "vitest";
import postgres from "postgres";
import { reactivationAudience } from "@/lib/agent-reactivation";
import { campaign, emptySegment } from "@/lib/wa-campaign";
import { candidates } from "@/server/campaigns/service";
const rules = { idle: 30, frequency: 90 };
it("preserva a regra da reativação no disparo e rejeita intervalos inválidos", () => {
  const audience = { ...rules, sender: "meta", stage: "", service: "" };
  expect(reactivationAudience.safeParse(audience).success).toBe(true);
  expect(
    reactivationAudience.safeParse({ ...audience, frequency: 0 }).success,
  ).toBe(false);
  expect(
    reactivationAudience.safeParse({ ...audience, idle: 731 }).success,
  ).toBe(false);
  expect(
    campaign.parse({
      sender: "meta",
      filters: emptySegment,
      name: "Teste",
      reactivation: rules,
      first: { kind: "meta", model: "promo", variables: [] },
      hours: 24,
      follow: null,
    }).reactivation,
  ).toEqual(rules);
});
const url = process.env.AGENT_TEST_DB;
it.skipIf(!url)(
  "revalida consentimento, atividade, pausa e frequência por telefone a cada envio",
  async () => {
    if (!url || new URL(url).hostname !== "127.0.0.1")
      throw Error("Somente PostgreSQL descartável");
    const pg = postgres(url);
    const org = crypto.randomUUID(),
      id = crypto.randomUUID(),
      phone = "5551999992222",
      alias = "555199992222",
      job = crypto.randomUUID();
    try {
      await pg`insert into organization(id,name) values(${org},'Teste')`;
      await pg`insert into contact(wa_identity,id,organization_id,name,phone) values(${phone},${id},${org},'Teste',${phone})`;
      await pg`insert into conversation(id,organization_id,contact_id,last_inbound_at,last_message_at) values(${id},${org},${id},now()-interval '50 days',now()-interval '50 days')`;
      const get = async (currentJob?: string) =>
        (
          await candidates(
            org,
            "meta",
            emptySegment,
            [id],
            undefined,
            pg,
            rules,
            currentJob,
          )
        )[0]?.reason;
      expect(await get()).toBe("Sem autorização");
      await pg`insert into wa_marketing_permission(organization_id,phone,allowed,source) values(${org},${phone},true,'Teste')`;
      expect(await get()).toBe("");
      await pg`insert into wa_campaign(id,organization_id,name,spec) values(${job},${org},'Teste','{}')`;
      await pg`insert into wa_campaign_job(id,organization_id,campaign_id,contact_id,phone,name,step,state,due) values(${job},${org},${job},${id},${alias},'Teste',1,'sending',now())`;
      expect(await get()).toBe("Limite de frequência");
      expect(await get(job)).toBe("");
      await pg`update wa_campaign_job set state='sent',sent=now()-interval '50 days' where id=${job}`;
      expect(await get()).toBe("Limite de frequência");
      await pg`update conversation set last_message_at=now() where id=${id}`;
      expect(await get()).toBe("Interação recente");
      await pg`update conversation set archived=true where id=${id}`;
      expect(await get()).toBe("Atendimento suspenso");
      await pg`update conversation set archived=false,last_message_at=last_inbound_at where id=${id}`;
      await pg`insert into wa_marketing_permission(organization_id,phone,allowed,source) values(${org},${alias},false,'Opt-out')`;
      expect(await get(job)).toBe("Descadastrado");
      expect(
        await candidates(
          org,
          "uaz:other",
          emptySegment,
          [id],
          undefined,
          pg,
          rules,
        ),
      ).toHaveLength(0);
    } finally {
      await pg`delete from organization where id=${org}`;
      await pg.end();
    }
  },
);
