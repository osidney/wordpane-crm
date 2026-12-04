import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getSql } from "@/lib/db";
import { saveApify, monthSpend } from "@/server/prospecting/apify";
import {
  enrichmentCandidates,
  processEnrichmentJob,
} from "@/server/prospecting/enrichment-worker";

const site = "https://oficina.exemplo.com.br/";
const fixture = {
  originalStartUrl: site,
  emails: ["oficina@exemplo.com.br"],
  phones: ["(51) 99999-0000"],
  whatsapps: ["https://wa.me/5551999990000"],
  employees: [{ name: "Nome de teste", title: "Comercial" }],
};
it("só reconhece WhatsApp publicado com evidência e limita candidatos por fonte", () => {
  const [record] = enrichmentCandidates("website", [fixture, fixture], 1);
  expect(record).toMatchObject({
    source: "website",
    sourceUrl: site,
    whatsapp: "https://wa.me/5551999990000",
    people: [{ name: "Nome de teste", role: "Comercial", url: site }],
  });
  expect(
    enrichmentCandidates(
      "website",
      [{ ...fixture, whatsapps: ["https://wa.me.fake.com/5551999990000"] }],
      1,
    )[0]?.whatsapp,
  ).toBeUndefined();
});

it("ignora telefones classificados como incertos pela fonte", () => {
  const candidate = {
    ...fixture,
    phones: [],
    phonesUncertain: ["(51) 99999-8888"],
  };
  expect(
    enrichmentCandidates("website", [candidate], 1)[0]?.phone,
  ).toBeUndefined();
});

const testDb = new URL(
  process.env.DATABASE_URL || "postgres://localhost/unused",
);
const isolated =
  process.env.PROSPECTING_POSTGRES_TEST === "1" &&
  ["localhost", "127.0.0.1"].includes(testDb.hostname) &&
  /^\/qa_prospect_[a-z0-9_]+$/.test(testDb.pathname);
describe.runIf(isolated)(
  "execução, reconciliação e orçamento de enriquecimento",
  () => {
    const org = randomUUID(),
      company = randomUUID(),
      job = randomUUID(),
      source = randomUUID();
    let submissions = 0,
      polls = 0,
      origin = "";
    beforeAll(async () => {
      const sql = getSql();
      await sql`insert into organization(id,name) values(${org},'Escopo de teste')`;
      await saveApify(org, {
        token: "somente-fake-apify",
        maxResults: 4,
        maxChargeUsd: 0.5,
        monthlyBudgetUsd: 1,
      });
      await sql`insert into prospect_company(id,organization_id,name,website) values(${company},${org},'Oficina',${site})`;
      await sql`insert into prospect_enrichment_job(id,organization_id,company_id,request_id,request_hash,fields,sources,budget_usd) values(${job},${org},${company},${randomUUID()},'teste',array['email','whatsapp'],array['website'],0.5)`;
      await sql`insert into prospect_enrichment_source(id,job_id,source,max_charge_usd) values(${source},${job},'website',0.5)`;
      vi.stubGlobal("fetch", async (raw: string, init: RequestInit = {}) => {
        const url = new URL(raw);
        if (url.host !== "api.apify.com") throw Error("Destino inesperado");
        if (init.method === "POST") {
          submissions++;
          expect(url.searchParams.get("maxTotalChargeUsd")).toBe("0.5");
          expect(url.searchParams.get("maxItems")).toBe("4");
          origin = new Headers(init.headers).get("user-agent")!;
          throw Error("Simulação de resposta perdida após aceite");
        }
        if (url.pathname.endsWith("/runs"))
          return Response.json({
            data: { items: [{ id: "qa-run", meta: { userAgent: origin } }] },
          });
        if (url.pathname.endsWith("/actor-runs/qa-run"))
          return Response.json({
            data: {
              id: "qa-run",
              status: polls++ === 0 ? "RUNNING" : "SUCCEEDED",
              defaultDatasetId: "qa-data",
              usageTotalUsd: 0.17,
            },
          });
        if (url.pathname.endsWith("/datasets/qa-data/items"))
          return Response.json([fixture]);
        if (url.pathname.includes("/acts/"))
          return Response.json({
            data: {
              pricingInfos: [
                {
                  pricingModel: "PAY_PER_EVENT",
                  startedAt: "2020-01-01",
                  isPPEPlatformUsagePaidByUser: false,
                },
              ],
            },
          });
        throw Error("Rota inesperada na simulação");
      });
    });
    afterAll(async () => {
      await getSql()`delete from organization where id=${org}`;
      vi.unstubAllGlobals();
    });
    it("reserva, pausa módulo desativado, recupera run sem relançar, importa evidência e reconcilia custo", async () => {
      const sql = getSql();
      expect(await monthSpend(sql, org)).toBe(0.5);
      expect(await processEnrichmentJob()).toBe(false);
      await sql`insert into settings_module(organization_id,module) values(${org},'prospecting')`;
      const tick = async () => {
        await sql`update prospect_enrichment_source set next_at=now() where id=${source}`;
        return processEnrichmentJob();
      };
      await Promise.all([processEnrichmentJob(), processEnrichmentJob()]);
      for (let i = 0; i < 4; i++) await tick();
      expect(submissions).toBe(1);
      expect(polls).toBe(2);
      expect(await monthSpend(sql, org)).toBeCloseTo(0.17);
      const [r] =
        await sql`select r.status run_status,j.status,p.email,p.whatsapp from prospect_enrichment_source r join prospect_enrichment_job j on j.id=r.job_id join prospect_company p on j.company_id=p.id where r.id=${source}`;
      expect(r).toMatchObject({
        run_status: "completed",
        status: "completed",
        email: "oficina@exemplo.com.br",
        whatsapp: "5551999990000",
      });
      expect(
        (
          await sql`select count(*)::int n from prospect_outreach where organization_id=${org}`
        )[0]?.n,
      ).toBe(0);
    });
  },
);
