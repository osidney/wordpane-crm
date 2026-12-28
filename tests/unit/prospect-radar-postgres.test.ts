import {randomUUID} from "node:crypto";
import {afterAll,beforeAll,describe,expect,it,vi} from "vitest";
import {getSql} from "@/lib/db";
import {chatJson} from "@/lib/ai";
import type {SessionContext} from "@/lib/auth/session";
import {ingestDiscovery} from "@/server/prospecting/companies";
import {changeRadar, monitorProspects, radarFeed, radarSummary} from "@/server/prospecting/radar";
import {radarQuery} from "@/server/prospecting/radar-model";

vi.mock("@/lib/ai",()=>({chatJson:vi.fn(async ()=>({
  ok:true,data:{verdict:"request",next:"check_request",quote:"Preciso de um site"},
}))}));
const database = new URL(process.env.DATABASE_URL || "postgresql://localhost/unused");
const isolated = process.env.PROSPECT_RADAR_TEST === "1" &&
  ["127.0.0.1","localhost"].includes(database.hostname) && /^\/qa_prospect_\w+$/.test(database.pathname);

describe.runIf(isolated)("radar em PostgreSQL isolado",()=>{
  const org=randomUUID(), user=randomUUID(), search=randomUUID(), other=randomUUID();
  const session:SessionContext={organizationId:org,userId:user,role:"owner"};
  const create={op:"create",service:"Criação de sites",signal:"keywords",keywords:["site"],backfill:true} as const;
  const query = radarQuery.parse({});
  const initial={name:"Aurora",externalId:"threads:aurora",
    evidence:[{url:"https://www.threads.net/aurora",label:"Threads · Preciso de um site para meu negócio"}]};
  beforeAll(async ()=>{
    vi.stubEnv("APP_BASE_URL","http://localhost:3000");
    vi.stubEnv("BETTER_AUTH_SECRET",randomUUID());
    vi.stubEnv("ENCRYPTION_KEY",Buffer.alloc(32).toString("base64"));
    vi.stubEnv("META_WEBHOOK_VERIFY_TOKEN",randomUUID());
    const sql=getSql();
    await sql`insert into organization(id,name,slug) values(${org},'QA Radar',${org})`;
    await sql`insert into "user"(id,name,email) values(${user},'QA Radar',${user+"@example.org"})`;
    await sql`insert into member(id,user_id,organization_id,role) values(${randomUUID()},${user},${org},'owner')`;
    await sql`insert into settings_module(organization_id,module) values(${org},'prospecting')`;
    const spec={query:"Novos clientes",sources:["threads"]};
    await sql`insert into prospect_search(id,organization_id,request_id,spec,cadence)
      values(${search},${org},${randomUUID()},${JSON.stringify(spec)}::text::jsonb,'once')`;
    await ingestDiscovery(org,search,"Sites",[initial]);
  });
  afterAll(async ()=>{
    const sql=getSql();
    await sql`delete from organization where id=${org}`;
    await sql`delete from "user" where id=${user}`;
    vi.unstubAllEnvs();
  });
  it("isola organizações e papéis, detecta novos e salvos, preserva revisão e limita análise", async ()=>{
    const config = {...create,keywords:[...create.keywords]};
    await expect(changeRadar({...session,role:"member"},config)).rejects.toMatchObject({status:403});
    await expect(changeRadar(session,config)).resolves.toMatchObject({found:1});
    await expect(changeRadar(session,config)).rejects.toMatchObject({status:409});
    const {rules,items}=await radarFeed(session,query);
    const signal=items[0]!;
    expect(signal).toMatchObject({kind:"request",name:"Aurora",query:"Novos clientes"});
    expect(await radarSummary(org)).toEqual({requests:1,pending:1,rules:1});
    const {companyIds}=await ingestDiscovery(org,search,"Sites",[
      initial,{...initial,name:"Cedro",externalId:"threads:cedro",evidence:[{url:"https://www.threads.net/cedro",label:"Site recém-lançado"}]},
    ]);
    await Promise.all([monitorProspects(org,companyIds,search),monitorProspects(org,companyIds,search)]);
    expect(await radarSummary(org)).toEqual({requests:1,pending:2,rules:1});
    const review={op:"review",id:signal.id,status:"reviewed"} as const;
    expect((await radarFeed({...session,organizationId:other},query)).total).toBe(0);
    await expect(changeRadar({...session,organizationId:other},review)).rejects.toMatchObject({status:404});
    const member={...session,role:"member",access:{memberId:"a",confidential:false,
      policy:{scope:"all",triage:true,modules:{prospecting:"read"},actions:[]}}} satisfies SessionContext;
    expect((await radarFeed(member,query)).canReview).toBe(false);
    await expect(changeRadar(member,review)).rejects.toMatchObject({status:403});
    expect(chatJson).not.toHaveBeenCalled();
    const analyze={op:"analyze",id:signal.id,confirmed:true} as const;
    await expect(changeRadar({...session,role:"member"},analyze)).rejects.toMatchObject({status:403});
    const result=await Promise.allSettled([changeRadar(session,analyze),changeRadar(session,analyze)]);
    expect(result.filter(r=>r.status==="fulfilled")).toHaveLength(1);
    expect(chatJson).toHaveBeenCalledTimes(1);
    await changeRadar(session,review);
    await monitorProspects(org,companyIds,search);
    const feed=await radarFeed(session,{...query,status:"reviewed",term:"auror",rule:rules[0]!.id});
    expect(feed.items[0]?.analysis?.verdict).toBe("request");
    expect(await radarSummary(org)).toEqual({requests:0,pending:1,rules:1});
    await changeRadar(session,{op:"archive",id:rules[0]!.id});
    expect(await radarSummary(org)).toEqual({requests:0,pending:1,rules:0});
    await expect(changeRadar(session,{...config,signal:"missing_site",keywords:[]})).resolves.toMatchObject({found:0});
  });
});
