import {randomUUID} from "node:crypto";
import {afterAll,beforeAll,describe,expect,it,vi} from "vitest";
import {getSql} from "@/lib/db";
import {searchSpec, type SearchSpec} from "@/server/prospecting/apify-actors";
import {applyDestination, checkDestination, highFitDestination} from "@/server/prospecting/destinations";

const url = new URL(process.env.DATABASE_URL || "postgresql://localhost/unused");
const isolated = process.env.PROSPECTING_POSTGRES_TEST === "1" &&
  ["127.0.0.1","localhost"].includes(url.hostname) && /^\/qa_prospect_\w+$/.test(url.pathname);

describe.runIf(isolated)("destinos da extração no PostgreSQL isolado",()=>{
  const org=randomUUID(),other=randomUUID(),user=randomUUID(),owner=randomUUID(),stage=randomUUID();
  const operator=randomUUID(),member=randomUUID(),list=randomUUID(),archived=randomUUID(),foreign=randomUUID();
  const first=randomUUID(),known=randomUUID(),removed=randomUUID(),discarded=randomUUID();
  const previous=randomUUID(),search=randomUUID(),request=randomUUID();
  const labels = {common:randomUUID(),missingSite:randomUUID(),advertiser:randomUUID(),
    restaurant:randomUUID(),newCompany:randomUUID(),highFit:randomUUID()};
  const spec:SearchSpec = searchSpec.parse({
    requestId:randomUUID(),query:"Restaurantes",service:"Site",sources:["meta_ads","ifood"],limit:10,
    consent:true,mode:"review",listId:list,labelIds:[labels.common],
    rules:Object.entries(labels).filter(([key])=>key!=="common").map(([when,labelId])=>({when,labelId})),
    specialist:{id:"especialista",ownerId:owner,revision:1},
    autoDeal:{confirmed:true,stageId:stage,funnelId:"principal"},
  });
  beforeAll(async ()=>{
    vi.stubEnv("APP_BASE_URL","http://localhost:3000");
    vi.stubEnv("BETTER_AUTH_SECRET",randomUUID());
    vi.stubEnv("ENCRYPTION_KEY",Buffer.alloc(32).toString("base64"));
    vi.stubEnv("META_WEBHOOK_VERIFY_TOKEN",randomUUID());
    const sql=getSql();
    await sql`insert into organization(id,name,slug) values(${org},'QA Destinos',${org}),(${other},'QA Outra',${other})`;
    await sql`insert into "user"(id,name,email) values
      (${user},'QA Admin',${user+"@example.org"}),(${operator},'QA Equipe',${operator+"@example.org"})`;
    await sql`insert into member(id,user_id,organization_id,role) values
      (${owner},${user},${org},'owner'),(${member},${operator},${org},'member')`;
    await sql`insert into settings_module(organization_id,module) values(${org},'prospecting')`;
    await sql`insert into pipeline_stage(id,organization_id,name,position) values(${stage},${org},'Entrada',1)`;
    await sql`insert into prospect_list(id,organization_id,name,archived)
      values (${list},${org},'Prospecção',false),(${archived},${org},'Anterior',true),(${foreign},${other},'Outra',false)`;
    for (const [name,id] of Object.entries(labels))
      await sql`insert into crm_label(organization_id,id,name,category,color) values(${org},${id},${name},'Origem',1)`;
    await sql`insert into crm_label(organization_id,id,name,category,color,archived)
      values(${org},${archived},'Anterior','Origem',1,true),(${other},${foreign},'Externa','Origem',1,false)`;
    await sql`insert into prospect_search(id,organization_id,owner_id,request_id,spec,cadence) values
      (${previous},${org},${owner},${randomUUID()},'{}','once'),
      (${search},${org},${owner},${spec.requestId},${JSON.stringify(spec)}::text::jsonb,'once')`;
    await sql`insert into prospect_company(id,organization_id,name,status,website,phone) values
      (${first},${org},'Aurora','new',null,'5511999990001'),(${known},${org},'Cedro','qualified','https://example.org',null),
      (${discarded},${org},'Dispensada','discarded',null,null),(${removed},${org},'Removida','new',null,null),
      (${foreign},${other},'Outra organização','new',null,null)`;
    await sql`insert into prospect_discovery(organization_id,search_id,company_id,service,sources,found_at,removed_at) values
      (${org},${previous},${known},'Design','{maps}',now()-interval '2 days',null),
      (${org},${search},${first},'Site','{ifood}',now(),null),
      (${org},${search},${known},'Site','{meta_ads}',now(),null),
      (${org},${search},${discarded},'Site','{ifood}',now(),null),
      (${org},${search},${removed},'Site','{ifood}',now(),now())`;
  });
  afterAll(async ()=>{
    const sql=getSql();
    await sql`delete from organization where id in (${org},${other})`;
    await sql`delete from "user" where id in (${user},${operator})`;
    vi.unstubAllEnvs();
  });
  it("limita rótulos, regras e combinações de coleta, qualificação e negócios",async()=>{
    const sql=getSql();
    const valid=(changes:Partial<SearchSpec>, actor:string|null=owner)=>
      sql.begin(tx=>checkDestination(tx,org,actor,{...spec,...changes}));
    expect(searchSpec.safeParse({...spec,labelIds:Array(13).fill(labels.common)}).success).toBe(false);
    expect(searchSpec.safeParse({...spec,rules:Array(6).fill(spec.rules![0])}).success).toBe(false);
    expect(searchSpec.safeParse({...spec,autoDeal:{...spec.autoDeal,confirmed:false}}).success).toBe(false);
    await expect(valid({service:"a".repeat(121)})).rejects.toMatchObject({status:422});
    await expect(valid({collectOnly:true})).rejects.toMatchObject({status:422});
    await expect(valid({mode:"task",autoDeal:undefined})).rejects.toMatchObject({status:422});
    await expect(valid({specialist:undefined})).rejects.toMatchObject({status:403});
    await expect(valid({autoDeal:{...spec.autoDeal!,stageId:randomUUID()}})).rejects.toMatchObject({status:409});
    await expect(valid({},member)).rejects.toMatchObject({status:403});
    await expect(valid({},null)).rejects.toMatchObject({status:403});
    for (const invalid of [archived,foreign]) {
      await expect(valid({listId:invalid})).rejects.toMatchObject({status:409});
      await expect(valid({labelIds:[invalid]})).rejects.toMatchObject({status:403});
    }
  });
  it("aplica lista e etiquetas corretas uma vez, sem reincluir itens removidos manualmente",async()=>{
    const sql=getSql();
    const run=()=>applyDestination(org,search,[first,known,discarded,removed,foreign]);
    await Promise.all([run(),run()]);
    const members=await sql`select company_id from prospect_list_item where organization_id=${org} and list_id=${list}`;
    expect(new Set(members.map(m=>m.company_id))).toEqual(new Set([first,known]));
    const assigned=await sql`select label_id,record_id from crm_record_label where organization_id=${org} and record_kind='prospect'`;
    const byCompany=(id:string)=>new Set(assigned.filter(r=>r.record_id===id).map(r=>r.label_id));
    expect(assigned).toHaveLength(6);
    expect(byCompany(first)).toEqual(new Set([labels.common,labels.missingSite,labels.restaurant,labels.newCompany]));
    expect(byCompany(known)).toEqual(new Set([labels.common,labels.advertiser]));
    expect(await sql`select actor from crm_record_label_history where organization_id=${org} and actor=${user} and added`).toHaveLength(6);
    await sql`delete from prospect_list_item where organization_id=${org} and company_id=${known}`;
    await sql`delete from crm_record_label where organization_id=${org} and record_id=${known} and label_id=${labels.advertiser}`;
    await run();
    expect(await sql`select 1 from prospect_list_item where organization_id=${org} and company_id=${known}`).toHaveLength(0);
    expect(await sql`select 1 from crm_record_label where organization_id=${org} and label_id=${labels.advertiser}`).toHaveLength(0);
    expect(await sql`select 1 from lead where organization_id=${org}`).toHaveLength(0);
  });
  it("só importa alta aderência com evidência e destino válido, sem duplicar negociação e etiqueta",async()=>{
    const sql=getSql();
    const run=()=>highFitDestination(org,search,first,request);
    await sql`insert into prospect_outreach(id,organization_id,company_id,search_id,service,mode,state,fit,
      specialist_id,specialist_name,specialist_revision)
      values(${request},${org},${first},${search},'Site','review','ready','high','especialista','IA',1)`;
    await run(); // nenhuma evidência
    await sql`update prospect_outreach set fit='medium',evidence='[{"url":"https://example.org","label":"Restaurante"}]' where id=${request}`;
    await run();
    await sql`update prospect_outreach set fit='high',service='Design' where id=${request}`;
    await run();
    await sql`update prospect_outreach set service='Site',specialist_id='outro' where id=${request}`;
    await run();
    await sql`update prospect_outreach set specialist_id='especialista' where id=${request}`;
    await highFitDestination(org,search,first,randomUUID());
    await highFitDestination(other,search,first,request);
    await sql`update prospect_list set archived=true where organization_id=${org} and id=${list}`;
    await run();
    const [note]=await sql`select automation_note from prospect_discovery where organization_id=${org} and search_id=${search} and company_id=${first}`;
    expect(note?.automation_note).toMatch(/lista/i);
    expect(await sql`select 1 from crm_record_label where organization_id=${org} and label_id=${labels.highFit}`).toHaveLength(0);
    expect(await sql`select 1 from lead where organization_id=${org}`).toHaveLength(0);
    await sql`update prospect_list set archived=false where organization_id=${org} and id=${list}`;
    await run();
    await run();
    expect(await sql`select record_id from crm_record_label where organization_id=${org} and label_id=${labels.highFit}`).toEqual([{record_id:first}]);
    expect(await sql`select company_id,search_id,service from prospect_deal where organization_id=${org}`)
      .toEqual([{company_id:first,search_id:search,service:"Site"}]);
    expect(await sql`select deal_owner_id,stage_id from lead where organization_id=${org}`)
      .toEqual([{deal_owner_id:owner,stage_id:stage}]);
  });
});
