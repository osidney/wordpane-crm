import { beforeEach, afterAll, describe, expect, it, vi } from "vitest";
import { getSql } from "@/lib/db";
import {
  enrichmentHistory,
  startEnrichment,
  reviewEnrichment,
  finishEnrichment,
} from "@/server/prospecting/enrichment";
import type { EnrichmentInput } from "@/server/prospecting/enrichment-model";
const url = new URL(
  process.env.DATABASE_URL || "postgresql://localhost/unused",
);
const enabled =
  process.env.PROSPECT_ENRICHMENT_TEST === "1" &&
  ["127.0.0.1", "localhost"].includes(url.hostname) &&
  /^\/qa_prospect_\w+$/.test(url.pathname);
describe.runIf(enabled)("persistência do enriquecimento em PostgreSQL", () => {
  let org: string,
    user: string,
    memberId: string,
    id: string,
    input: EnrichmentInput;
  const orgs: string[] = [],
    users: string[] = [];
  const provider = {
    name: "Araucária Estúdio",
    source: "website",
    sourceUrl: "https://araucaria.com.br/contato",
    email: "comercial@araucaria.com.br",
    phone: "5541999990001",
  };
  beforeEach(async () => {
    vi.stubGlobal("fetch", () => {
      throw Error("rede desabilitada");
    });
    const sql = getSql();
    org = crypto.randomUUID();
    user = crypto.randomUUID();
    memberId = crypto.randomUUID();
    id = crypto.randomUUID();
    orgs.push(org);
    users.push(user);
    await sql`insert into organization(id,name,slug) values(${org},'QA',${org})`;
    await sql`insert into "user"(id,name,email) values(${user},'QA',${user + "@example.org"})`;
    await sql`insert into member(id,user_id,organization_id,role) values(${memberId},${user},${org},'owner')`;
    await sql`insert into prospect_apify_config(organization_id,secret,max_charge_usd,max_results,monthly_budget_usd) values(${org},'{}',1,5,2)`;
    await sql`insert into prospect_company(id,organization_id,name,website,email) values(${id},${org},${provider.name},'https://araucaria.com.br','manual@araucaria.com.br')`;
    input = {
      companyIds: [id],
      fields: ["phone", "email"],
      sources: ["website"],
      consent: true,
      requestId: crypto.randomUUID(),
      approvedChargeUsd: 0.5,
    };
  });
  afterAll(async () => {
    for (const id of orgs)
      await getSql()`delete from organization where id=${id}`;
    for (const id of users) await getSql()`delete from "user" where id=${id}`;
    vi.unstubAllGlobals();
  });
  it("reserva no lote, é idempotente e impede outra busca simultânea para a mesma empresa", async () => {
    const second = crypto.randomUUID();
    await getSql()`insert into prospect_company(id,organization_id,name) values(${second},${org},'Catarina')`;
    input.companyIds.push(second);
    const [first, replay] = await Promise.all([
      startEnrichment(org, user, input),
      startEnrichment(org, user, input),
    ]);
    expect(first.jobs.map((r) => r.id).sort()).toEqual(
      replay.jobs.map((r) => r.id).sort(),
    );
    expect((await enrichmentHistory(org, null, true)).config.reservedUsd).toBe(
      1,
    );
    await expect(
      startEnrichment(org, user, { ...input, approvedChargeUsd: 1 }),
    ).rejects.toThrow("outra seleção");
    await expect(
      startEnrichment(org, user, { ...input, requestId: crypto.randomUUID() }),
    ).rejects.toThrow("em andamento");
  });
  it("não permite extrapolar orçamento, agir em outra org ou iniciar como membro", async () => {
    await expect(
      startEnrichment(org, user, {
        ...input,
        sources: ["maps", "website", "facebook"],
        approvedChargeUsd: 1,
      }),
    ).rejects.toThrow("orçamento");
    await expect(
      startEnrichment(org, user, {
        ...input,
        companyIds: [crypto.randomUUID()],
      }),
    ).rejects.toThrow("indisponível");
    await getSql()`update member set role='member' where id=${memberId}`;
    await expect(startEnrichment(org, user, input)).rejects.toThrow(
      "administradores",
    );
    expect((await enrichmentHistory(org, null, false)).jobs).toHaveLength(0);
  });
  it("aplica campos vazios, preserva o manual, registra fontes, e aceita revisão apenas nesta organização", async () => {
    const [job] = (await startEnrichment(org, user, input)).jobs;
    await finishEnrichment(org, job!.id, [provider]);
    await finishEnrichment(org, job!.id, [provider]);
    const h = (await enrichmentHistory(org, id, true)).jobs[0]!;
    expect(h.status).toBe("review");
    expect(h.fields).toHaveLength(2);
    const pending = h.fields.find(
      (f: { field: string }) => f.field === "email",
    );
    expect(pending).toMatchObject({
      currentValue: "manual@araucaria.com.br",
      status: "pending",
      sourceUrl: provider.sourceUrl,
    });
    const review = {
      id: h.id,
      decisions: [{ id: pending.id, action: "accept" as const }],
    };
    await expect(
      reviewEnrichment(crypto.randomUUID(), user, review),
    ).rejects.toThrow();
    await reviewEnrichment(org, user, review);
    await reviewEnrichment(org, user, review);
    expect((await enrichmentHistory(org, id, true)).jobs[0]?.status).toBe(
      "completed",
    );
    const [updated] =
      await getSql()`select email,phone,permissions,edited_fields from prospect_company where id=${id}`;
    expect(updated).toMatchObject({
      email: provider.email,
      phone: provider.phone,
      permissions: [],
      edited_fields: ["email"],
    });
  });
  it("não sobrescreve atualização posterior e permite descartar a sugestão antiga", async () => {
    const [job] = (await startEnrichment(org, user, input)).jobs;
    await finishEnrichment(org, job!.id, [provider]);
    const s = (await enrichmentHistory(org, id, true)).jobs[0]!.fields.find(
      (f: { field: string }) => f.field === "email",
    );
    await getSql()`update prospect_company set email='novo@araucaria.com.br' where id=${id}`;
    await expect(
      reviewEnrichment(org, user, {
        id: job!.id,
        decisions: [{ id: s.id, action: "accept" }],
      }),
    ).rejects.toThrow("mudou");
    await reviewEnrichment(org, user, {
      id: job!.id,
      decisions: [{ id: s.id, action: "reject" }],
    });
    expect(
      (await getSql()`select email from prospect_company where id=${id}`)[0]
        ?.email,
    ).toBe("novo@araucaria.com.br");
  });
  it("aceita dois perfis de fontes diferentes preservando a rede cadastrada",async()=>{
    const known={platform:"instagram",url:"https://instagram.com/araucaria"};
    const added={platform:"facebook",url:"https://facebook.com/araucaria"};
    const another={platform:"linkedin",url:"https://linkedin.com/company/araucaria"};
    await getSql()`update prospect_company set profiles=${JSON.stringify([known])}::text::jsonb where id=${id}`;
    const [job]=(await startEnrichment(org,user,{...input,fields:["profiles"],sources:["website","maps"]})).jobs;
    await finishEnrichment(org,job!.id,[{...provider,profiles:[known,added]},{...provider,source:"maps",profiles:[another]}]);
    const suggestions=(await enrichmentHistory(org,id,true)).jobs[0]!.fields;
    expect(suggestions).toHaveLength(2);
    await reviewEnrichment(org,user,{id:job!.id,decisions:suggestions.map((s:{id:string})=>({id:s.id,action:"accept"}))});
    const [row]=await getSql()`select profiles from prospect_company where id=${id}`;
    expect(row!.profiles).toHaveLength(3);
    expect(row!.profiles).toEqual(expect.arrayContaining([known,added,another]));
  });
});
