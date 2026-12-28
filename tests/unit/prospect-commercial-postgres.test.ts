import { randomUUID } from "node:crypto";
import { describe, it, expect } from "vitest";
import { getSql } from "@/lib/db";
import {
  commercialOptions,
  convertSelection,
  importMissionCompany,
} from "@/server/prospecting/commercial-batch";
import { resolvePeriod } from "@/server/analytics/period";
import { prospectingResults } from "@/server/analytics/results-commercial";
import { companyReport } from "@/server/prospecting/company-report";
import { convertCompany } from "@/server/prospecting/company-conversion";

const url = new URL(process.env.DATABASE_URL || "postgres://localhost/unused");
const enabled =
  process.env.PROSPECTING_POSTGRES_TEST === "1" &&
  ["127.0.0.1", "localhost"].includes(url.hostname) &&
  /^\/qa_prospect_\w+$/.test(url.pathname);

describe.runIf(enabled)("comercial da prospecção", () => {
  it("preserva cartão principal, evita duplicação entre buscas e revalida prévia, histórico e escopo", async () => {
    const sql = getSql(),
      org = randomUUID(),
      actor = randomUUID(),
      owner = randomUUID(),
      stage = randomUUID(),
      first = randomUUID(),
      second = randomUUID(),
      legacy = randomUUID(),
      duplicate = randomUUID(),
      label = randomUUID(),
      other = randomUUID();
    const s = { organizationId: org, userId: actor, role: "owner" };
    const input = {
      ids: [first, second, duplicate],
      ownerIds: [owner],
      labelIds: [label],
      deal: {
        service: "Criação de site",
        funnelId: "principal",
        stageId: stage,
        cycle: "once" as const,
      },
    };
    await sql`insert into organization(id,name,slug) values(${org},'QA conversão',${org}),(${other},'Outra',${other})`;
    try {
      await sql`insert into "user"(id,name,email) values(${actor},'QA',${actor + "@example.test"})`;
      await sql`insert into member(organization_id,id,user_id,role) values(${org},${owner},${actor},'owner')`;
      await sql`insert into settings_module(organization_id,module) values(${org},'prospecting')`;
      await sql`insert into pipeline_stage(id,organization_id,name,position) values(${stage},${org},'Entrada',1)`;
      await sql`insert into prospect_company(id,organization_id,name,phone,email) values
        (${first},${org},'Primeira','(11) 99999-0001',null),(${second},${org},'Segunda',null,'empresa@example.org'),
        (${duplicate},${org},'Duplicada','5511999990001',null),(${legacy},${org},'Individual','5511999990002',null)`;
      await sql`insert into crm_label(organization_id,id,name,category,color) values(${org},${label},'Prospecção','Origem',1)`;
      const firstSearch = randomUUID();
      await sql`insert into prospect_search(id,organization_id,request_id,spec,cadence)
        values(${firstSearch},${org},${randomUUID()},'{"service":"Criação de site","query":"Serviços"}','once')`;
      await sql`insert into prospect_discovery(organization_id,search_id,company_id,service,sources)
        values(${org},${firstSearch},${first},'Criação de site','{maps,instagram}'),
        (${org},${firstSearch},${second},'Criação de site','{}')`;
      await sql`insert into prospect_search_source(id,search_id,source,actor,max_charge_usd,cost_usd)
        values(${randomUUID()},${firstSearch},'maps','qa',1,0.5),(${randomUUID()},${firstSearch},'instagram','qa',1,0.2)`;
      const options = await commercialOptions(s);
      expect(options.current).toBe(owner);
      expect(options.labels[0]?.id).toBe(label);
      const preview = await convertSelection(s, input);
      expect(preview.rows.map((r) => r.status)).toEqual([
        "new",
        "new",
        "duplicate",
      ]);
      expect(
        await sql`select id from contact where organization_id=${org}`,
      ).toHaveLength(0);
      const confirmation = {
        requestId: randomUUID(),
        revision: preview.revision,
      };
      const [result, again] = await Promise.all([
        convertSelection(s, input, confirmation),
        convertSelection(s, input, confirmation),
      ]);
      expect(result).toEqual(again);
      expect(
        await sql`select id from contact where organization_id=${org}`,
      ).toHaveLength(2);
      expect(
        await sql`select label_id from crm_contact_label where organization_id=${org}`,
      ).toHaveLength(2);
      expect(
        await sql`select lead_id from lead_stage_event where organization_id=${org}`,
      ).toHaveLength(2);
      expect((await convertSelection(s, input)).rows[0]?.status).toBe(
        "duplicate",
      );
      const leadId = result.rows[0]!.leadId!;
      const [old] =
        await sql`select id,stage_id,next_action,next_due,deal_owner_id from lead where id=${leadId} and is_primary`;
      expect(old?.deal_owner_id).toBe(owner);
      const searches = [randomUUID(), randomUUID()];
      for (const searchId of searches) {
        await sql`insert into prospect_search(id,organization_id,request_id,spec,cadence)
          values(${searchId},${org},${randomUUID()},'{"service":"Tráfego pago","query":"Agências"}','once')`;
        await sql`insert into prospect_discovery(organization_id,search_id,company_id,service,sources)
          values(${org},${searchId},${first},'Tráfego pago','{instagram}')`;
        await sql`insert into prospect_search_source(id,search_id,source,actor,max_charge_usd,cost_usd)
          values(${randomUUID()},${searchId},'instagram','qa',1,0.1)`;
      }
      const mission = {
        service: "Tráfego pago",
        searchId: searches[0]!,
        funnelId: "principal",
        stageId: stage,
        ownerId: owner,
        requestId: randomUUID(),
      };
      expect(
        (await importMissionCompany(other, actor, first, mission)).ok,
      ).toBe(false);
      expect((await importMissionCompany(org, actor, first, mission)).ok).toBe(
        true,
      );
      expect((await importMissionCompany(org, actor, first, mission)).ok).toBe(
        true,
      );
      expect(
        (
          await importMissionCompany(org, actor, first, {
            ...mission,
            searchId: searches[1]!,
            requestId: randomUUID(),
          })
        ).ok,
      ).toBe(false);
      expect(
        await sql`select id,stage_id,next_action,next_due,deal_owner_id from lead where id=${leadId} and is_primary`,
      ).toEqual([old]);
      expect(
        await sql`select id from lead where organization_id=${org} and not is_primary`,
      ).toHaveLength(1);
      expect(
        await sql`select lead_id from prospect_deal where organization_id=${org} and company_id=${first}`,
      ).toHaveLength(2);
      const [extra] =
        await sql`select id,contact_id from lead where organization_id=${org} and not is_primary`;
      for (const id of [leadId, extra!.id]) {
        await sql`insert into booking(id,organization_id,kind,lead_id,scheduled_at,duration_minutes)
          values(${randomUUID()},${org},'session',${id},now(),30)`;
        await sql`insert into lead_stage_event(id,organization_id,lead_id,contact_id,to_stage_name,to_stage_kind)
          values(${randomUUID()},${org},${id},${extra!.contact_id},'Ganha','won'),
           (${randomUUID()},${org},${id},${extra!.contact_id},'Ganha','won')`;
        await sql`insert into asaas_charge(id,organization_id,lead_id,conversation_id,environment,fingerprint,payer_key,amount_cents,description,due_date,billing_type,payment_status)
          values(${randomUUID()},${org},${id},${randomUUID()},'production',${randomUUID()},'qa',${id === leadId ? 2000 : 3000},'Teste','2026-12-09','PIX','RECEIVED')`;
      }
      await sql`insert into booking(id,organization_id,kind,contact_id,scheduled_at,duration_minutes)
        values(${randomUUID()},${org},'session',${extra!.contact_id},now(),30)`;
      const report = await companyReport(org, true);
      expect(report.total).toMatchObject({
        found: 2,
        listed: 2,
        converted: 3,
        won: 2,
        revenueCents: 5000,
        meetings: 3,
        costUsd: 0.9,
      });
      expect(report.bySource.find((r) => r.source === "maps")).toMatchObject({
        found: 1,
        converted: 1,
        meetings: 1,
        won: 1,
        revenueCents: 2000,
        costUsd: 0.5,
      });
      expect(
        report.bySource.find((r) => r.source === "instagram"),
      ).toMatchObject({
        found: 1,
        converted: 1,
        meetings: 2,
        won: 1,
        revenueCents: 3000,
        costUsd: 0.4,
      });
      expect(
        report.bySearch.find((r) => r.searchId === searches[1]),
      ).toMatchObject({ converted: 0, won: 0, meetings: 0 });
      expect(
        report.byService.find((r) => r.service === "Criação de site"),
      ).toMatchObject({ converted: 2, won: 1, meetings: 1 });
      expect(
        report.byService.find((r) => r.service === "Tráfego pago"),
      ).toMatchObject({ converted: 1, won: 1, meetings: 2 });
      const restricted = await companyReport(org, false);
      expect(
        [
          restricted.total,
          ...restricted.bySource,
          ...restricted.byService,
          ...restricted.bySearch,
        ].every((r) => r?.revenueCents === null),
      ).toBe(true);
      const period = resolvePeriod({ timezone: "UTC" });
      const cohort = await prospectingResults(s, period);
      expect(cohort?.found.current).toBe(2);
      expect(cohort?.won?.current).toBe(1);
      expect(cohort?.linked?.current).toBe(2);
      expect(cohort?.groups.source.find((g) => g.key === "maps")).toMatchObject(
        { found: 1, linked: 1, won: 1 },
      );
      expect(cohort?.groups.service).toHaveLength(1);
      expect(cohort?.groups.service[0]?.label).toBe("Criação de site");
      await sql`update lead_stage_event set approximate=true where organization_id=${org} and lead_id=${leadId} and to_stage_kind='won'`;
      await sql`delete from prospect_deal where organization_id=${org} and company_id=${second}`;
      const secondaryWin = await prospectingResults(s, period);
      expect(secondaryWin?.won?.current).toBe(1);
      expect(secondaryWin?.linked?.current).toBe(2);
      expect(secondaryWin?.outcomes.won?.records.map((r) => r.id)).toEqual([
        first,
      ]);
      const withoutPipeline = await prospectingResults(
        {
          ...s,
          role: "member",
          access: {
            memberId: owner,
            confidential: false,
            policy: {
              scope: "all",
              triage: true,
              actions: [],
              modules: { prospecting: "read", results: "read" },
            },
          },
        },
        period,
      );
      expect(withoutPipeline?.won).toBeNull();
      expect(withoutPipeline?.linked).toBeNull();
      expect(withoutPipeline?.groups.source[0]?.won).toBeNull();
      const preexisting = randomUUID(),
        third = randomUUID(),
        shared = randomUUID();
      await sql`insert into contact(id,name,wa_identity,organization_id) values(${preexisting},'Contato sem telefone na ficha','5511999990999',${org})`;
      await sql`insert into prospect_company(id,organization_id,name,phone) values(${third},${org},'Terceira','11999990999')`;
      await sql`insert into lead(id,organization_id,contact_id,stage_id,service_name,next_action) values(${shared},${org},${preexisting},${stage},'criação de site','Apresentar proposta')`;
      const manual = { ...input, ids: [third] };
      const match = await convertSelection(s, manual);
      expect(match.rows[0]).toMatchObject({
        status: "matched",
        operation: "link",
        leadId: shared,
        contactId: preexisting,
      });
      await convertSelection(s, manual, {
        requestId: randomUUID(),
        revision: match.revision,
      });
      expect(
        await sql`select id,next_action from lead where organization_id=${org} and contact_id=${preexisting}`,
      ).toEqual([{ id: shared, next_action: "Apresentar proposta" }]);
      const contactOnly = { ids: [legacy], labelIds: [], ownerIds: [] };
      const before = await convertSelection(s, contactOnly);
      await sql`update prospect_company set phone='5511999990003' where id=${legacy}`;
      await expect(
        convertSelection(s, contactOnly, {
          requestId: randomUUID(),
          revision: before.revision,
        }),
      ).rejects.toMatchObject({ status: 409 });
      const fresh = await convertSelection(s, contactOnly);
      const saved = await convertSelection(s, contactOnly, {
        requestId: randomUUID(),
        revision: fresh.revision,
      });
      expect(saved.rows[0]?.contactId).toBeTruthy();
      expect(saved.rows[0]?.leadId).toBeNull();
      const one = await convertCompany(org, actor, legacy, {
        funnelId: "principal",
        stageId: stage,
      });
      expect(one.contactId).toBe(saved.rows[0]?.contactId);
      expect(
        await sql`select lead_id from prospect_deal where organization_id=${org} and company_id=${legacy}`,
      ).toEqual([{ lead_id: one.leadId }]);
      await expect(
        convertSelection(s, { ...input, ownerIds: [randomUUID()] }),
      ).rejects.toMatchObject({ status: 422 });
      await expect(
        convertSelection(s, { ...input, labelIds: [randomUUID()] }),
      ).rejects.toMatchObject({ status: 422 });
    } finally {
      await sql`delete from organization where id in (${org},${other})`;
      await sql`delete from "user" where id=${actor}`;
    }
  });
});
