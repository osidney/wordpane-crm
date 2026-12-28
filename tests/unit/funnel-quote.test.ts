import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getSql } from "@/lib/db";
import { PATCH as review } from "@/app/api/pipeline/leads/[id]/ai/route";
import { moverEtapaPorElCerebro } from "@/server/bot/stage";
import { updateFunnelAi } from "@/server/funnels/ai";
import type { FunnelAiConfig } from "@/lib/funnel-ai";
import { quoteRequested, quotedProduct } from "@/server/funnels/quote";

const session = vi.hoisted(()=>({ organizationId:"",userId:"",role:"owner" }));
vi.mock("@/lib/api",async original=>({
  ...await original<typeof import("@/lib/api")>(),
  withAuth: (handler: (session:unknown, req:Request, ctx:unknown)=>Promise<Response>) =>
    (req:Request,ctx:unknown)=>handler(session,req,ctx),
}));

describe("pedido de cotação",()=>{
  it("identifica pedido explícito e respeita cancelamentos",()=>{
    expect(quoteRequested("Quero um orçamento do servidor de 2 GB.")).toBe(true);
    expect(quoteRequested("Quanto custa esse serviço?")).toBe(true);
    expect(quoteRequested("Não quero mais orçamento.")).toBe(false);
    expect(quoteRequested("Proposta visualizada ontem.")).toBe(false);
  });
  it("resolve apenas um item que consta na mensagem e não confunde tamanhos",()=>{
    const plans = ["Servidor de 2GB","Servidor de 12 GB"].map(name=>({id:name,name,description:"",unitCents:200}));
    expect(quotedProduct("Quero um orçamento do SERVIDOR de 2 GB!",plans)?.name).toBe("Servidor de 2GB");
    expect(quotedProduct("Servidor de 12 GB",plans)?.name).toBe("Servidor de 12 GB");
    expect(quotedProduct("Compare Servidor de 12 GB e servidor de 2 GB",plans)).toBeNull();
    expect(quotedProduct("Quero orçamento de hospedagem",plans)).toBeNull();
  });
});

const database = new URL(process.env.DATABASE_URL || "postgresql://localhost/unused");
describe.runIf(process.env.FUNNEL_QUOTE_TEST === "1" && database.hostname === "127.0.0.1" &&
  database.pathname === "/qa_funnel_quote")("cotação transacional no PostgreSQL",()=>{
  const org = randomUUID(), user = randomUUID(), assignee = randomUUID(), product = randomUUID();
  const newStage = randomUUID(), quoteStage = randomUUID();
  const rules = [{stageId:quoteStage,fields:["Serviço"],nextAction:"Preparar cotação",quote:{dueHours:3}}];
  const quoteText = "Quero um orçamento do Servidor de 2 GB.";

  beforeAll(async()=>{
    vi.stubEnv("APP_BASE_URL","http://localhost:3000");
    vi.stubEnv("BETTER_AUTH_SECRET","fixture-not-an-auth-secret");
    vi.stubEnv("ENCRYPTION_KEY",Buffer.alloc(32,1).toString("base64"));
    vi.stubEnv("META_WEBHOOK_VERIFY_TOKEN","quote-fixture");
    session.organizationId = org;
    session.userId = user;
    const pg = getSql();
    await pg`insert into organization(id,name,slug) values(${org},'QA Funil',${org})`;
    await pg`insert into "user"(id,name,email) values(${user},'QA Funil',${user+"@example.org"})`;
    await pg`insert into member(id,user_id,organization_id,role) values(${assignee},${user},${org},'owner')`;
    await pg`insert into settings_module(organization_id,module) values(${org},'tasks'),(${org},'proposals')`;
    await pg`insert into pipeline_stage(id,organization_id,name,position,kind)
      values(${newStage},${org},'Novo',1,'open'),(${quoteStage},${org},'Cotação solicitada',2,'open')`;
    await pg`insert into proposal_product(id,organization_id,name,unit_cents) values(${product},${org},'Servidor de 2GB',8900)`;
  });

  afterAll(async()=>{
    await getSql()`delete from crm_proposal where organization_id=${org}`;
    await getSql()`delete from organization where id=${org}`;
    await getSql()`delete from "user" where id=${user}`;
    await getSql().end();
    vi.unstubAllEnvs();
  });

  async function fixture(mode:FunnelAiConfig["mode"], text=quoteText) {
    const pg = getSql();
    const contact = randomUUID(), conversation = randomUUID(), lead = randomUUID(), evidence = randomUUID();
    expect(await updateFunnelAi(org,"principal",{mode,rules})).toBe("ok");
    await pg`insert into contact(id,organization_id,wa_identity,name,ficha) values(${contact},${org},${contact},'Cliente QA','{"Serviço":"Servidor de 2 GB"}')`;
    await pg`insert into conversation(id,organization_id,contact_id,assignee_id) values(${conversation},${org},${contact},${assignee})`;
    await pg`insert into lead(id,organization_id,contact_id,stage_id) values(${lead},${org},${contact},${newStage})`;
    await pg`insert into message(id,organization_id,conversation_id,direction,text) values(${evidence},${org},${conversation},'in',${text})`;
    return {lead,conversation,evidence,move:()=>moverEtapaPorElCerebro({organizationId:org,conversationId:conversation,stage:quoteStage})};
  }

  it("aplica o movimento automático e gera um único rascunho e uma tarefa",async()=>{
    const data = await fixture("automatic");
    const concurrent = await Promise.all([data.move(),data.move()]);
    expect(concurrent.filter(result=>result.ok && result.changed)).toHaveLength(1);
    expect(await data.move()).toMatchObject({ok:true,changed:false});
    const records = await getSql()`
      select x.evidence_id,x.product_id,p.lead_id,p.total_cents,p.status,t.assignee_id,t.title,t.links
      from funnel_quote_execution x join crm_proposal p on p.id=x.proposal_id
      join crm_task t on t.id=x.task_id where x.organization_id=${org} and x.lead_id=${data.lead}`;
    expect(records).toEqual([expect.objectContaining({
      evidence_id:data.evidence, product_id:product,lead_id:data.lead,total_cents:8900,status:"draft",assignee_id:assignee,
      title:"Preparar cotação",links:[{kind:"lead",id:data.lead},{kind:"message",id:data.evidence}],
    })]);
  });

  it("revisa uma cotação com a mensagem original após nova mensagem e revalida produto",async()=>{
    const data = await fixture("suggest");
    expect(await data.move()).toMatchObject({ok:true,changed:false,suggested:true});
    const pg = getSql();
    const [row] = await pg`select id,quote from funnel_ai_suggestion where organization_id=${org} and lead_id=${data.lead}`;
    expect(row?.quote).toMatchObject({productId:product});
    await pg`insert into message(id,organization_id,conversation_id,direction,text)
      values(${randomUUID()},${org},${data.conversation},'in','Vocês aceitam cartão?')`;
    await pg`update proposal_product set archived_at=now() where id=${product}`;
    const response = await review(new Request("http://localhost:3000/api/pipeline/leads/"+data.lead+"/ai",{
      method:"PATCH",headers:{"Content-Type":"application/json",Origin:"http://localhost:3000"},
      body:JSON.stringify({suggestionId:row?.id,action:"apply"}),
    }),{params:Promise.resolve({id:data.lead})});
    expect(response.status,await response.clone().text()).toBe(200);
    const {prepared} = await response.json();
    expect(prepared).toMatchObject({taskId:expect.any(String),proposalId:null});
  });

  it("respeita o modo manual e o atendimento humano",async()=>{
    const manual = await fixture("manual");
    expect(await manual.move()).toMatchObject({ok:false,code:"funnel_manual"});
    const paused = await fixture("automatic");
    await getSql()`update conversation set ai_enabled=false where id=${paused.conversation}`;
    expect(await paused.move()).toMatchObject({ok:false,code:"ai_paused"});
    const withoutEvidence = await fixture("automatic","Recebi a sua mensagem.");
    expect(await withoutEvidence.move()).toMatchObject({ok:false,code:"funnel_criteria"});
    const rows = await getSql()`select id from funnel_quote_execution where lead_id in (${manual.lead},${paused.lead},${withoutEvidence.lead})`;
    expect(rows).toHaveLength(0);
  });
});
