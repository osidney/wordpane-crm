import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { getSql } from "@/lib/db";
import { companyReport } from "@/server/prospecting/company-report";
const url = new URL(process.env.DATABASE_URL || "postgres://localhost/unused");
const enabled =
  process.env.PROSPECTING_POSTGRES_TEST === "1" &&
  ["127.0.0.1", "localhost"].includes(url.hostname) &&
  /^\/qa_prospect_\w+$/.test(url.pathname);
describe.runIf(enabled)("resultados comerciais da prospecção", () => {
  it("deduplica os serviços, mantém a primeira atribuição e permite conciliar a lista após uma remoção", async () => {
    const sql = getSql(),
      org = randomUUID(),
      first = randomUUID(),
      other = randomUUID(),
      repeat = randomUUID(),
      company = randomUUID(),
      second = randomUUID();
    await sql`insert into organization(id,name,slug) values(${org},'Provas de atribuição',${org})`;
    try {
      const empty = await companyReport(org);
      expect(empty.total).toMatchObject({
        found: 0,
        listed: 0,
        searchCount: 0,
        revenueCents: 0,
      });
      for (const [id, service] of [
        [first, "Consultoria"],
        [other, "Hospedagem"],
        [repeat, "consultoria"],
      ]) {
        await sql`insert into prospect_search(id,organization_id,request_id,spec,cadence) values(${id!},${org},${randomUUID()},${JSON.stringify({ service, query: "Empresas", location: "São Paulo" })}::text::jsonb,'once')`;
      }
      await sql`insert into prospect_company(id,organization_id,name,status,converted_at) values(${company},${org},'Primeira','qualified',now()),(${second},${org},'Segunda','new',null)`;
      await sql`insert into prospect_discovery(organization_id,search_id,company_id,service,found_at,removed_at) values
        (${org},${first},${company},'Consultoria',now()-interval '2 days',now()),
        (${org},${other},${company},'Hospedagem',now()-interval '1 day',null),
        (${org},${repeat},${company},'consultoria',now(),null),
        (${org},${repeat},${second},'consultoria',now(),null)`;
      const contact = randomUUID(),
        lead = randomUUID(),
        stage = randomUUID();
      await sql`insert into contact(id,organization_id,phone,name,wa_identity) values(${contact},${org},'5511999990000','Empresa teste','5511999990000')`;
      await sql`insert into pipeline_stage(id,organization_id,name,position) values(${stage},${org},'Atendimento',1)`;
      await sql`insert into lead(id,organization_id,contact_id,stage_id) values(${lead},${org},${contact},${stage})`;
      await sql`update prospect_company set lead_id=${lead},contact_id=${contact} where id=${company}`;
      await sql`insert into booking(id,organization_id,kind,lead_id,scheduled_at,duration_minutes) values(${randomUUID()},${org},'session',${lead},now(),30)`;
      await sql`insert into lead_stage_event(id,organization_id,lead_id,contact_id,to_stage_name,to_stage_kind) values(${randomUUID()},${org},${lead},${contact},'Ganha','won')`;
      await sql`insert into asaas_charge(id,organization_id,lead_id,conversation_id,environment,fingerprint,payer_key,amount_cents,description,due_date,billing_type,payment_status) values(${randomUUID()},${org},${lead},${randomUUID()},'production','qa','qa',12500,'Teste','2026-12-09','PIX','RECEIVED')`;
      for (const searchId of [first, repeat]) {
        await sql`insert into prospect_search_source(id,search_id,source,actor,max_charge_usd,cost_usd) values(${randomUUID()},${searchId},'website','qa',1,0.5)`;
      }
      const r = await companyReport(org);
      expect(r.total).toMatchObject({
        found: 2,
        listed: 2,
        fresh: 1,
        qualified: 1,
        converted: 1,
        searchCount: 3,
        won: 1,
        meetings: 1,
        revenueCents: 12500,
        costUsd: null,
      });
      expect(r.byService).toHaveLength(2);
      expect(
        r.byService.find((v) => v.service.toLowerCase() === "consultoria"),
      ).toMatchObject({
        found: 2,
        listed: 2,
        qualified: 1,
        converted: 1,
        searchCount: 2,
        won: 1,
        meetings: 1,
        revenueCents: 12500,
        costUsd: 1,
        costPerQualifiedUsd: 1,
        costPerCompanyUsd: 0.5,
      });
      expect(r.byService.find((v) => v.service === "Hospedagem")).toMatchObject(
        { found: 1, listed: 1, converted: 0 },
      );
      expect(r.bySearch.find((v) => v.searchId === first)).toMatchObject({
        found: 1,
        listed: 0,
        qualified: 0,
        converted: 1,
      });
    } finally {
      await sql`delete from organization where id=${org}`;
    }
  });
});
