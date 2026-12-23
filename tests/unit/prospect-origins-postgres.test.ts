import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getSql } from "@/lib/db";
import {
  companyDetails,
  ingestDiscovery,
  listCompanies,
  setDiscoveryRemoved,
} from "@/server/prospecting/companies";

const url = new URL(
  process.env.DATABASE_URL || "postgresql://localhost/unused",
);
const isolated =
  process.env.PROSPECTING_POSTGRES_TEST === "1" &&
  ["127.0.0.1", "localhost"].includes(url.hostname) &&
  /^\/qa_prospect_\w+$/.test(url.pathname);
describe.runIf(isolated)("origens das empresas", () => {
  const org = randomUUID(),
    primary = randomUUID(),
    secondary = randomUUID(),
    manual = randomUUID(),
    item = {
      name: "Clínica Ipê",
      externalId: "maps:ipe",
      city: "Estância",
      website: "https://ipe.exemplo.com.br",
    };
  const spec = { query: "Consultórios", location: "Estância", service: "Site" };
  let companyId: string;
  beforeAll(async () => {
    const sql = getSql();
    await sql`insert into organization(id,name,slug) values(${org},'Teste de origens',${org})`;
    for (const id of [primary, secondary])
      await sql`insert into prospect_search(id,organization_id,request_id,spec,cadence) values(${id},${org},${randomUUID()},${JSON.stringify(spec)}::text::jsonb,'once')`;
    await sql`insert into prospect_company(id,organization_id,name) values(${manual},${org},'Empresa sem busca')`;
    const first = await ingestDiscovery(org, primary, "Site", [item]);
    companyId = first.companyIds[0]!;
    await ingestDiscovery(org, secondary, "Hospedagem", [item]);
  });
  afterAll(async () => {
    await getSql()`delete from organization where id=${org}`;
  });
  it("filtra retornos e qualificação sem recalcular a base a cada página", async () => {
    await getSql()`update prospect_company set next_due=now(),status='qualified' where organization_id=${org} and id=${manual}`;
    const due = await listCompanies(org, { page: 1, dueToday: true });
    expect(due.items.map(x => x.id)).toEqual([manual]);
    expect(due.metrics.reduce((sum, row) => sum + row.saved, 0)).toBe(2);
    expect(due.metrics.reduce((sum, row) => sum + row.qualified, 0)).toBe(1);
    expect((await listCompanies(org, { page: 2, status: "qualified" })).total).toBe(1);
    expect((await listCompanies(org, { page: 1, dueToday: true, searchId: primary })).total).toBe(0);
  });
  it("retira só da busca escolhida, preserva identidade e histórico, e permite restaurar", async () => {
    const page = (searchId?: string, removed = false) =>
      listCompanies(org, { page: 1, searchId, removed });
    const initial = (await page(primary)).items[0]!;
    expect(initial.origins).toHaveLength(2);
    expect(initial.origins[0]).toMatchObject({
      query: spec.query,
      location: spec.location,
      removedAt: null,
    });
    await expect(
      setDiscoveryRemoved(randomUUID(), companyId, primary, true),
    ).rejects.toThrow("Origem não encontrada");
    const removed = await setDiscoveryRemoved(org, companyId, primary, true);
    expect(
      (await setDiscoveryRemoved(org, companyId, primary, true)).removedAt,
    ).toEqual(removed.removedAt);
    expect((await page(primary)).total).toBe(0);
    expect((await page(secondary)).total).toBe(1);
    expect((await page(primary, true)).items[0]!.origins).toHaveLength(1);
    expect((await page()).total).toBe(2);
    expect(
      (await ingestDiscovery(org, primary, "Site", [item])).companyIds,
    ).toEqual([]);
    await setDiscoveryRemoved(org, companyId, secondary, true);
    expect((await page()).items.map((x) => x.id)).toEqual([manual]);
    const details = await companyDetails(org, companyId);
    expect(details.discoveries).toHaveLength(2);
    expect(
      details.discoveries.every(
        (d) => d.removedAt && d.observations[0]?.name === item.name,
      ),
    ).toBe(true);
    await setDiscoveryRemoved(org, companyId, primary, false);
    expect((await page(primary)).items[0]!.services).toEqual(["Site"]);
    expect((await page(secondary, true)).total).toBe(1);
  });
});
