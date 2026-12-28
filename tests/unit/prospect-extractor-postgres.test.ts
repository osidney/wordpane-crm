import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getSql } from "@/lib/db";
import { apifyUsage, createSearch, saveApify, searchHistory } from "@/server/prospecting/apify";
import { processApifyJob } from "@/server/prospecting/apify-worker";
import { searchSpec, source } from "@/server/prospecting/apify-actors";

const db = new URL(process.env.DATABASE_URL || "postgresql://localhost/unused");
const isolated =
  process.env.PROSPECT_EXTRACTOR_TEST === "1" &&
  ["127.0.0.1", "localhost"].includes(db.hostname) &&
  /^\/qa_prospect_\w+$/.test(db.pathname);

describe.runIf(isolated)("extrator de leads em PostgreSQL isolado", () => {
  const org = randomUUID(),
    user = randomUUID(),
    listId = randomUUID();
  const spec = searchSpec.parse({
    requestId: randomUUID(),
    query: "Preciso de site",
    location: "Curitiba, PR",
    service: "Site",
    limit: 3,
    consent: true,
    collectOnly: true,
    sources: ["threads", "olx"],
    approvedChargeUsd: 0.5,
    listId,
  });
  const provider = vi.fn(async (address: string, init: RequestInit) => {
    const u = new URL(address);
    if (u.pathname.endsWith("/runs") && init.method === "POST")
      return Response.json({ data: { id: "simulado", status: "READY" } });
    if (u.pathname.startsWith("/v2/acts/"))
      return Response.json({
        data: {
          pricingInfos: [
            {
              pricingModel: "PAY_PER_EVENT",
              startedAt: "2020-01-01T00:00:00.000Z",
              minimalMaxTotalChargeUsd: u.pathname.includes("olx") ? 2 : 0.1,
            },
          ],
        },
      });
    if (u.pathname === "/v2/actor-runs/simulado")
      return Response.json({
        data: { status: "SUCCEEDED", defaultDatasetId: "simulado", usageTotalUsd: 0.002 },
      });
    if (u.pathname === "/v2/datasets/simulado/items")
      return Response.json([
        {
          username: "empresa",
          userId: "1",
          text: "Preciso de um site",
          url: "https://www.threads.com/@empresa/post/exemplo",
        },
      ]);
    throw Error("Chamada inesperada no teste simulado");
  });

  beforeAll(async () => {
    vi.stubEnv("APP_BASE_URL", "http://localhost:3000");
    vi.stubEnv("BETTER_AUTH_SECRET", randomUUID());
    vi.stubEnv("ENCRYPTION_KEY", Buffer.alloc(32).toString("base64"));
    vi.stubEnv("META_WEBHOOK_VERIFY_TOKEN", randomUUID());
    vi.stubGlobal("fetch", provider);
    const sql = getSql();
    await sql`insert into organization(id,name,slug) values(${org},'QA Extrator',${org})`;
    await sql`insert into "user"(id,name,email) values(${user},'QA',${user + "@example.org"})`;
    await sql`insert into member(id,user_id,organization_id,role) values(${randomUUID()},${user},${org},'owner')`;
    await sql`insert into settings_module(organization_id,module) values(${org},'prospecting')`;
    await sql`insert into prospect_list(id,organization_id,name) values(${listId},${org},'Lista QA')`;
    await saveApify(org, {
      token: "token-ficticio",
      maxResults: 5,
      maxChargeUsd: 1,
      monthlyBudgetUsd: 2,
    });
  });
  afterAll(async () => {
    const sql = getSql();
    await sql`delete from organization where id=${org}`;
    await sql`delete from "user" where id=${user}`;
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  it("limita custo, trata falha parcial e salva na lista sem criar abordagem ou tarefa", async () => {
    const sql = getSql();
    // This worker leases pending jobs globally. Never claim another test's queue.
    expect(
      await sql`select id from prospect_search_source where status in ('queued','starting','running') and next_at<=now() limit 1`,
    ).toHaveLength(0);
    await expect(
      createSearch(org, user, { ...spec, sources: source.options }),
    ).rejects.toMatchObject({ status: 409 });
    const id = await createSearch(org, user, spec);
    expect(await createSearch(org, user, spec)).toBe(id);
    expect(await apifyUsage(org)).toMatchObject({ reservedUsd: 1 });
    for (let i = 0; i < 3; i++) {
      await sql`update prospect_search_source set next_at=now()-interval '1 day' where search_id=${id}`;
      expect(await processApifyJob()).toBe(true);
    }
    const billable = provider.mock.calls.filter(([, opts]) => opts.method === "POST");
    expect(billable).toHaveLength(1);
    expect(billable[0]?.[0]).toContain("maxTotalChargeUsd=0.5");
    expect(JSON.parse(String(billable[0]?.[1].body))).toMatchObject({
      extractContacts: false,
      maxItems: 3,
    });
    const history = await searchHistory(org, "", 1);
    expect(history.items[0]).toMatchObject({
      id,
      collectOnly: true,
      found: 1,
      status: "partial",
      details: [
        { source: "olx", found: 0, status: "failed", cost: 0, cap: 0.5 },
        { source: "threads", found: 1, status: "completed", cost: 0.002, cap: 0.5 },
      ],
    });
    expect((await searchHistory(randomUUID(), "", 1)).items).toHaveLength(0);
    expect((await apifyUsage(org)).reservedUsd).toBeCloseTo(0.002);
    expect(
      await sql`select c.name from prospect_list_item i join prospect_company c on i.company_id=c.id and c.organization_id=i.organization_id where i.organization_id=${org} and i.list_id=${listId}`,
    ).toEqual([{ name: "empresa" }]);
    expect(await sql`select id from prospect_outreach where organization_id=${org}`).toHaveLength(
      0,
    );
    expect(await sql`select id from crm_task where organization_id=${org}`).toHaveLength(0);
  });
});
