import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { getSql } from "@/lib/db";
import { empty, type Agent } from "@/lib/agent-team";
import { chatJson } from "@/lib/ai";
import {
  specialistBatch,
  specialistOptions,
  queueSpecialists,
} from "@/server/prospecting/specialist";
import { queueProspect, qualifyOne } from "@/server/prospecting/outreach";
import { processApifyJob } from "@/server/prospecting/apify-worker";
import { encryptSecret } from "@/lib/crypto";
import { initial } from "@/lib/autonomy";
import { verifyMissionActive, verifySend } from "@/server/prospecting/mission";
import { finishAutonomy } from "@/server/autonomy/gate";
import {
  createSearch,
  scheduleDueSearch,
  stopRecurring,
} from "@/server/prospecting/apify";
import { searchSpec } from "@/server/prospecting/apify-actors";

vi.mock("@/lib/ai", () => ({ chatJson: vi.fn() }));

const agent: Agent = {
  id: "qa-agent",
  name: "Lia",
  role: "SDR",
  enabled: true,
  tone: "Objetiva",
  model: "test-model",
  instructions: "Use perguntas abertas",
  knowledge: "Hospedagem gerenciada",
  permissions: ["qualify", "catalog"],
  cost: 0,
};
const team = { ...empty, enabled: true, agents: [agent] };

it("lista somente agentes aptos sem expor instruções ou conhecimento", () => {
  expect(specialistOptions({ ...team, enabled: false })).toEqual([]);
  expect(
    specialistOptions({
      ...team,
      agents: [
        agent,
        { ...agent, id: "disabled", enabled: false },
        { ...agent, id: "without", permissions: [] },
      ],
    }),
  ).toEqual([{ id: agent.id, name: agent.name, role: agent.role }]);
});

it("impede lotes vazios, duplicados, maiores que 25 ou com envio automático", () => {
  const id = randomUUID();
  const valid = {
    companyIds: [id],
    service: " Hospedagem ",
    ownerId: "seller",
    agentId: agent.id,
    revision: 1,
  };
  expect(specialistBatch.parse(valid).service).toBe("Hospedagem");
  for (const invalid of [
    { companyIds: [] },
    { companyIds: [id, id] },
    { companyIds: Array.from({ length: 26 }, () => randomUUID()) },
    { mode: "auto" },
    { service: " " },
  ]) {
    expect(specialistBatch.safeParse({ ...valid, ...invalid }).success).toBe(
      false,
    );
  }
});

const url = new URL(process.env.DATABASE_URL || "postgres://localhost/unused");
const enabled =
  process.env.PROSPECTING_POSTGRES_TEST === "1" &&
  ["127.0.0.1", "localhost"].includes(url.hostname) &&
  /^\/qa_prospect_specialists\w*$/.test(url.pathname);
describe.runIf(enabled)("especialistas na fila isolada de prospecção", () => {
  it("prepara revisão sem envio, preserva trabalho prévio e interrompe em troca de versão", async () => {
    const sql = getSql();
    const org = randomUUID(),
      user = randomUUID(),
      seller = randomUUID(),
      foreign = randomUUID();
    const fresh = randomUUID(),
      initial = randomUUID(),
      ready = randomUUID(),
      discarded = randomUUID(),
      outside = randomUUID(),
      auto = randomUUID();
    const service = "Hospedagem";
    await sql`insert into organization(id,name,slug) values(${org},'QA',${org}),(${foreign},'Outra',${foreign})`;
    try {
      await sql`insert into "user"(id,name,email) values(${user},'QA',${user + "@example.org"})`;
      await sql`insert into member(id,user_id,organization_id,role) values(${seller},${user},${org},'owner')`;
      await sql`insert into settings_module(organization_id,module) values(${org},'prospecting'),(${org},'proposals')`;
      await sql`insert into proposal_product(organization_id,name,unit_cents) values(${org},'Plano A',4500),(${foreign},'Plano B',5500)`;
      await sql`insert into agent_team_version(organization_id,revision,config) values(${org},1,${JSON.stringify(team)}::text::jsonb)`;
      await sql`insert into prospect_company(id,organization_id,name,status,website) values
        (${fresh},${org},'Nova','new','https://example.org'),
        (${initial},${org},'Inicial','new',null),
        (${ready},${org},'Pronta','new',null),
        (${auto},${org},'Automática','new',null),
        (${discarded},${org},'Descartada','discarded',null),
        (${outside},${foreign},'Externa','new',null)`;
      for (const id of [initial, ready, auto])
        await queueProspect(org, id, service, "task", null, seller);
      await sql`update prospect_outreach set draft='Preservar',state='ready' where company_id=${ready}`;
      await sql`update prospect_outreach set mode='auto',state='failed' where company_id=${auto}`;
      const batch = {
        companyIds: [fresh, initial, ready, discarded, outside, auto],
        ownerId: seller,
        service,
        agentId: agent.id,
        revision: 1,
      };
      await expect(
        queueSpecialists(org, { ...batch, ownerId: "invalid" }),
      ).rejects.toThrow("vendedor");
      const result = await queueSpecialists(org, batch);
      expect(result).toEqual({
        queued: 2,
        skipped: [ready, discarded, outside, auto],
      });
      expect((await queueSpecialists(org, batch)).queued).toBe(0);
      vi.mocked(chatJson).mockResolvedValue({
        ok: true,
        raw: "",
        data: {
          summary: "Site informado",
          fit: "high",
          fitReason: "Avaliar migração",
          sourceIndexes: [0],
          draft: "Como está o desempenho do site?",
        },
      });
      await qualifyOne();
      await qualifyOne();
      expect(chatJson).toHaveBeenCalledTimes(2);
      expect(vi.mocked(chatJson).mock.calls[0]?.[1][0]?.content).toContain(
        agent.knowledge,
      );
      const payload = vi.mocked(chatJson).mock.calls[0]?.[1][1]?.content;
      expect(payload).toContain("Plano A");
      expect(payload).not.toContain("Plano B");
      expect(vi.mocked(chatJson).mock.calls[0]?.[2]).toMatchObject({
        organizationId: org,
        model: agent.model,
        usageContext: { agent: { id: agent.id } },
      });
      const rows =
        await sql`select * from prospect_outreach where organization_id=${org}`;
      expect(rows).toHaveLength(4);
      expect(rows.find((x) => x.company_id === fresh)).toMatchObject({
        state: "ready",
        fit: "high",
        mode: "review",
        owner_id: seller,
        specialist_id: agent.id,
        campaign_id: null,
      });
      expect(rows.find((x) => x.company_id === initial)?.fit).toBeNull();
      expect(rows.find((x) => x.company_id === ready)?.draft).toBe("Preservar");
      expect(rows.find((x) => x.company_id === auto)?.mode).toBe("auto");
      await sql`insert into prospect_apify_config(organization_id,secret,max_charge_usd,max_results,monthly_budget_usd) values(${org},${JSON.stringify(encryptSecret("dummy-test-token"))}::text::jsonb,1,5,2)`;
      const spec = searchSpec.parse({
        requestId: randomUUID(),
        query: "Teste",
        service,
        sources: ["maps", "website"],
        limit: 1,
        mode: "review",
        consent: true,
        specialist: {
          id: agent.id,
          revision: 1,
          ownerId: seller,
          enrichSites: true,
        },
      });
      await expect(
        createSearch(org, user, { ...spec, mode: "auto" }),
      ).rejects.toThrow("revisão humana");
      await expect(
        createSearch(org, user, {
          ...spec,
          sources: ["maps", "website", "linkedin"],
        }),
      ).rejects.toThrow("orçamento");
      const searchId = await createSearch(org, user, spec);
      const [search] =
        await sql`select spec from prospect_search where id=${searchId}`;
      expect(search?.spec.specialist).toEqual({
        ...spec.specialist,
        name: agent.name,
      });
      const found = randomUUID();
      await sql`insert into prospect_company(id,organization_id,name) values(${found},${org},'Encontrada')`;
      await sql`insert into prospect_discovery(organization_id,search_id,company_id,service) values(${org},${searchId},${found},${service})`;
      await queueProspect(
        org,
        found,
        service,
        "review",
        searchId,
        seller,
        search?.spec.specialist,
      );
      await sql`update prospect_search_source set status='completed' where search_id=${searchId} and source='maps'`;
      await qualifyOne();
      expect(vi.mocked(chatJson)).toHaveBeenCalledTimes(2);
      const [waiting] =
        await sql`select state from prospect_outreach where company_id=${found}`;
      expect(waiting?.state).toBe("pending");
      const fetchMock = vi
        .fn()
        .mockRejectedValue(new Error("Consulta inesperada"));
      vi.stubGlobal("fetch", fetchMock);
      try {
        await processApifyJob();
        expect(fetchMock).not.toHaveBeenCalled();
      } finally {
        vi.unstubAllGlobals();
      }
      const [site] =
        await sql`select status,cost_usd::float8 as cost from prospect_search_source where search_id=${searchId} and source='website'`;
      expect(site).toMatchObject({ status: "completed", cost: 0 });
      // Simulate another search where a domain became available.
      await sql`update prospect_apify_config set monthly_budget_usd=4 where organization_id=${org}`;
      const another = await createSearch(org, user, {
        ...spec,
        requestId: randomUUID(),
        limit: 2,
      });
      const linked = randomUUID();
      await sql`insert into prospect_company(id,organization_id,name,website) values(${linked},${org},'Empresa vinculada','https://vinculada.example.org/')`;
      await sql`insert into prospect_discovery(organization_id,search_id,company_id,service) values(${org},${another},${linked},${service})`;
      await queueProspect(
        org,
        linked,
        service,
        "review",
        another,
        seller,
        search?.spec.specialist,
      );
      await sql`update prospect_search_source set status='completed' where search_id=${another} and source='maps'`;
      const siteFetch = vi
        .fn()
        .mockResolvedValueOnce(
          Response.json({
            data: {
              pricingInfos: [
                {
                  pricingModel: "PAY_PER_EVENT",
                  startedAt: "2020-01-01T00:00:00Z",
                },
              ],
            },
          }),
        )
        .mockResolvedValueOnce(Response.json({ data: { id: "dummy-run" } }))
        .mockResolvedValueOnce(
          Response.json({
            data: {
              status: "SUCCEEDED",
              defaultDatasetId: "dataset",
              usageTotalUsd: 0.12,
            },
          }),
        )
        .mockResolvedValueOnce(
          Response.json([
            {
              url: "https://vinculada.example.org/",
              emails: ["info@example.org"],
              description: "Loja virtual",
            },
            {
              url: "https://estranha.example.org/",
              emails: ["unrelated@example.org"],
            },
          ]),
        );
      vi.stubGlobal("fetch", siteFetch);
      try {
        await processApifyJob();
        expect(JSON.parse(siteFetch.mock.calls[1]?.[1].body).startUrls).toEqual(
          [{ url: "https://vinculada.example.org/" }],
        );
        await sql`update prospect_search_source set next_at=now() where search_id=${another} and source='website'`;
        await processApifyJob();
        expect(siteFetch).toHaveBeenCalledTimes(4);
      } finally {
        vi.unstubAllGlobals();
      }
      const updated =
        await sql`select id,email from prospect_company where organization_id=${org} and email is not null`;
      expect(updated).toEqual([{ id: linked, email: "info@example.org" }]);
      await sql`insert into agent_team_version(organization_id,revision,config) values(${org},2,${JSON.stringify(team)}::text::jsonb)`;
      await qualifyOne();
      expect(vi.mocked(chatJson)).toHaveBeenCalledTimes(2);
      const [stale] =
        await sql`select state,reason from prospect_outreach where company_id=${found}`;
      expect(stale?.state).toBe("failed");
      expect(stale?.reason).toContain("equipe mudou");
    } finally {
      await sql`delete from organization where id in (${org},${foreign})`;
      await sql`delete from "user" where id=${user}`;
    }
  });
  it("mantém a missão e a versão nas recorrências, respeita pausa, cota e interrupção", async () => {
    const sql = getSql();
    const org = randomUUID(),
      user = randomUUID(),
      seller = randomUUID(),
      company = randomUUID();
    await sql`insert into organization(id,name,slug) values(${org},'Missão',${org})`;
    try {
      await sql`insert into "user"(id,name,email) values(${user},'QA',${user + "@example.org"})`;
      await sql`insert into member(id,user_id,organization_id,role) values(${seller},${user},${org},'owner')`;
      await sql`insert into settings_module(organization_id,module) values(${org},'prospecting')`;
      await sql`insert into prospect_policy(organization_id,enabled) values(${org},true)`;
      await sql`insert into agent_team_version(organization_id,revision,config) values(${org},1,${JSON.stringify(team)}::text::jsonb)`;
      await sql`insert into prospect_apify_config(organization_id,secret) values(${org},${JSON.stringify(encryptSecret("dummy-test-token"))}::text::jsonb)`;
      const policy = {
        ...initial,
        mode: "auto",
        goal: "Prospectar clínicas",
        agents: [agent.id],
        actions: ["send", "research"],
        limit: 1,
      };
      await sql`insert into autonomy_control(organization_id,policies) values(${org},${JSON.stringify({ prospecting: policy })}::text::jsonb)`;
      const spec = searchSpec.parse({
        requestId: randomUUID(),
        query: "Clínicas",
        location: "Recife",
        service: "CRM",
        sources: ["maps"],
        limit: 1,
        mode: "auto",
        cadence: "weekly",
        consent: true,
        authorizeMission: true,
        specialist: { id: agent.id, revision: 1, ownerId: seller },
      });
      const parent = await createSearch(org, user, spec);
      await sql`update autonomy_control set paused=true where organization_id=${org}`;
      await sql`update prospect_search set next_at=now() where id=${parent}`;
      await scheduleDueSearch();
      const [delayed] =
        await sql`select recurrence_problem from prospect_search where id=${parent}`;
      expect(delayed?.recurrence_problem).toContain("pausada");
      const [log] =
        await sql`select status from autonomy_activity where organization_id=${org}`;
      expect(log?.status).toBe("blocked");
      await sql`update autonomy_control set paused=false where organization_id=${org}`;
      await sql`update prospect_search set next_at=now() where id=${parent}`;
      await scheduleDueSearch();
      const [child] =
        await sql`select id,spec from prospect_search where parent_id=${parent}`;
      expect(child?.spec.specialist).toMatchObject({
        id: agent.id,
        revision: 1,
        name: agent.name,
      });
      await sql`insert into prospect_company(id,organization_id,name) values(${company},${org},'Clínica')`;
      await sql`insert into prospect_discovery(organization_id,search_id,company_id,service) values(${org},${child!.id},${company},'CRM')`;
      await queueProspect(
        org,
        company,
        "CRM",
        "auto",
        child!.id,
        seller,
        child!.spec.specialist,
      );
      const [row] =
        await sql`select id,specialist_id,specialist_revision,mode from prospect_outreach where organization_id=${org}`;
      expect(row).toMatchObject({
        specialist_id: agent.id,
        specialist_revision: 1,
        mode: "auto",
      });
      const ticket = await verifySend(org, row!.id, agent.id, 1, true);
      expect(ticket).toBeTruthy();
      await finishAutonomy(ticket, "done");
      await expect(
        verifySend(org, randomUUID(), agent.id, 1, true),
      ).rejects.toThrow("Limite diário");
      await stopRecurring(org, parent);
      await expect(verifyMissionActive(org, child!.id)).rejects.toThrow(
        "interrompida",
      );
    } finally {
      await sql`delete from organization where id=${org}`;
      await sql`delete from "user" where id=${user}`;
    }
  });
});
