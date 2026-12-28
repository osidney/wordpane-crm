import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { exportProspects } from "@/server/prospecting/export";

const database = new URL(process.env.DATABASE_URL || "postgresql://localhost/unused");
const isolated = process.env.PROSPECT_EXPORT_TEST === "1" &&
  ["127.0.0.1","localhost"].includes(database.hostname) && /^\/qa_prospect_\w+$/.test(database.pathname);
describe.runIf(isolated)("exportação de empresas no PostgreSQL isolado",()=>{
  const org=randomUUID(),other=randomUUID(),id=randomUUID(),foreign=randomUUID(),listId=randomUUID();
  const session: SessionContext={organizationId:org,userId:randomUUID(),role:"owner"};
  beforeAll(async ()=>{
    vi.stubEnv("APP_BASE_URL","http://localhost:3000");
    vi.stubEnv("BETTER_AUTH_SECRET",randomUUID());
    vi.stubEnv("ENCRYPTION_KEY",Buffer.alloc(32).toString("base64"));
    vi.stubEnv("META_WEBHOOK_VERIFY_TOKEN",randomUUID());
    const sql=getSql();
    for (const [organization,company] of [[org,id],[other,foreign]] as const) {
      await sql`insert into organization(id,name,slug) values(${organization},'QA Exportação',${organization})`;
      await sql`insert into prospect_company(id,organization_id,name,cnpj,notes)
        values(${company},${organization},${organization===org ? "=Aurora" : "Outra empresa"},'00123456789012','anotação interna')`;
      await sql`insert into prospect_list(id,organization_id,name) values(${listId},${organization},'QA Lista')`;
      await sql`insert into prospect_list_item(list_id,organization_id,company_id) values(${listId},${organization},${company})`;
    }
  });
  afterAll(async ()=>{
    const sql=getSql();
    await sql`delete from organization where id in (${org},${other})`;
    vi.unstubAllEnvs();
  });
  it("exporta somente a organização e recusa dados de terceiros, inclusive seleções mistas",async()=>{
    const csv = await exportProspects(session,{listId,format:"csv"});
    expect(csv.headers.get("Content-Type")).toMatch(/^text\/csv/);
    expect(csv.headers.get("Cache-Control")).toContain("no-store");
    const contents=await csv.text();
    expect(contents).toContain("'=Aurora");
    expect(contents).not.toMatch(/Outra empresa|anotação interna/);
    const xlsx=await exportProspects(session,{ids:[id],format:"xlsx"});
    expect(xlsx.headers.get("Content-Type")).toMatch(/spreadsheetml/);
    expect(Buffer.from(await xlsx.arrayBuffer()).toString("ascii",0,2)).toBe("PK");
    await expect(exportProspects(session,{ids:[id,foreign],format:"xlsx"})).rejects.toMatchObject({status:404});
    await getSql()`update prospect_list set archived=true where organization_id=${org} and id=${listId}`;
    await expect(exportProspects(session,{listId,format:"csv"})).rejects.toMatchObject({status:404});
  });
});
