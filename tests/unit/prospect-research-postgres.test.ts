import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getSql } from "@/lib/db";
import type { SessionContext } from "@/lib/auth/session";
import { monthSpend, saveApify } from "@/server/prospecting/apify";
import { startEnrichment } from "@/server/prospecting/enrichment";
import { researchHistory, startResearch } from "@/server/prospecting/research";
import { processResearchJob } from "@/server/prospecting/research-worker";

const database = new URL(process.env.DATABASE_URL || "postgresql://localhost/unused");
const isolated = process.env.PROSPECT_RESEARCH_TEST === "1" &&
  ["127.0.0.1", "localhost"].includes(database.hostname) && /^\/qa_prospect_\w+$/.test(database.pathname);

describe.runIf(isolated)("fila persistente de pesquisa comercial", () => {
  const org = randomUUID(), user = randomUUID(), member = randomUUID(), company = randomUUID(), second = randomUUID();
  const session: SessionContext = { organizationId: org, userId: user, role: "owner" };
  const target = { company };
  const excerpt = "A Aurora Comercial oferece software para atendimento multicanal.";
  let submissions = 0;
  let attempts = 0;
  let agent = "";

  beforeAll(async () => {
    vi.stubEnv("OPENROUTER_API_TOKEN", "chave-de-teste");
    vi.stubEnv("OPENROUTER_MODEL", "fixture/briefing");
    vi.stubEnv("OPENROUTER_BASE_URL", "https://ai.fixture.example/v1");
    const sql = getSql();
    await sql`insert into organization(id,name,slug) values(${org},'QA Briefing',${org})`;
    await sql`insert into "user"(id,name,email) values(${user},'QA Briefing',${user + "@example.org"})`;
    await sql`insert into member(id,user_id,organization_id,role) values(${member},${user},${org},'owner')`;
    await sql`insert into settings_module(organization_id,module) values(${org},'prospecting')`;
    await sql`insert into prospect_company(id,organization_id,name,website,city)
      values(${company},${org},'Aurora Comercial','https://auroracomercial.com.br','Curitiba'),(${second},${org},'Outra Empresa','https://outraempresa.com.br','Recife')`;
    await saveApify(org, { token: "fixture-apify", maxResults: 4, maxChargeUsd: 1, monthlyBudgetUsd: 1 });
    vi.stubGlobal("fetch", async (raw: string, init: RequestInit = {}) => {
      const url = new URL(raw);
      if (url.host === "ai.fixture.example") {
        attempts++;
        return Response.json({ choices: [{ message: { content: JSON.stringify({
          facts: [{ type: "offer", quote: excerpt, sourceId: 1 }],
          hypotheses: ["Pode haver oportunidade de organizar o atendimento."],
          questions: ["Como a equipe acompanha as conversas dos clientes?"],
        }) } }] });
      }
      if (url.host !== "api.apify.com") throw new Error("Rede desativada para outros destinos.");
      if (init.method === "POST") {
        submissions++;
        expect(url.searchParams.get("maxTotalChargeUsd")).toBe("0.7");
        expect(url.searchParams.get("maxItems")).toBe("2");
        agent = new Headers(init.headers).get("user-agent") ?? "";
        throw new Error("Resposta da Apify foi perdida depois do aceite.");
      }
      if (url.pathname.endsWith("/runs"))
        return Response.json({ data: { items: [{ id: "fixture-run", meta: { userAgent: agent } }] } });
      if (url.pathname.endsWith("/actor-runs/fixture-run"))
        return Response.json({ data: { id: "fixture-run", status: "SUCCEEDED", defaultDatasetId: "fixture-data", usageTotalUsd: 0.19 } });
      if (url.pathname.endsWith("/datasets/fixture-data/items"))
        return Response.json([{ organicResults: [{
          url: "https://auroracomercial.com.br/servicos", title: "Aurora Comercial", websiteContent: { text: excerpt },
        }] }]);
      return Response.json({ data: { pricingInfos: [{
        pricingModel: "PAY_PER_EVENT", startedAt: "2020-01-01", isPPEPlatformUsagePaidByUser: false,
      }] } });
    });
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await getSql()`delete from organization where id=${org}`;
    await getSql()`delete from "user" where id=${user}`;
    await getSql().end();
  });

  it("confirma idempotência, teto compartilhado, recuperação do run e histórico", async () => {
    const input = { requestId: randomUUID(), service: "Consultoria de atendimento", approvedChargeUsd: 0.7 };
    const [created, repeated] = await Promise.all([
      startResearch(session, target, input), startResearch(session, target, input),
    ]);
    expect(repeated.id).toBe(created.id);
    expect(await monthSpend(getSql(), org)).toBe(0.7);
    await expect(startEnrichment(org, user, {
      requestId: randomUUID(), companyIds: [second], fields: ["website"], sources: ["website"],
      consent: true, approvedChargeUsd: 0.5,
    })).rejects.toThrow("orçamento");
    const limited: SessionContext = { ...session, role: "member", access: { memberId: member, confidential: false, policy: {
      scope: "all", triage: true, modules: { prospecting: "read" }, actions: [],
    } } };
    await expect(startResearch(limited, target, input)).rejects.toThrow("perfil");
    expect((await researchHistory(limited, target)).canStart).toBe(false);
    await expect(researchHistory({ ...session, organizationId: randomUUID() }, target)).rejects.toThrow("não encontrada");
    for (let i = 0; i < 3; i++) {
      await getSql()`update prospect_research_job set next_at=now() where organization_id=${org} and id=${created.id}`;
      expect(await processResearchJob()).toBe(true);
    }
    expect(submissions).toBe(1);
    expect(attempts).toBe(1);
    expect(await monthSpend(getSql(), org)).toBe(0.19);
    expect((await researchHistory(session, target)).items[0]).toMatchObject({
      id: created.id, status: "completed", costUsd: 0.19,
      brief: { facts: [{ type: "offer", quote: excerpt, sourceId: 1 }] },
    });
  });
});
