// Only the isolated disposable Compose project can receive synthetic records.
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
const replica = process.env.CRM_TEST_REPLICA;
const write = !!replica;
if(write) assert.equal(replica,"wpservicos247");
const host=replica||"wordpane-crm-local";
const origin="http://127.0.0.1:"+(write?3247:3220);
assert.equal(execFileSync("docker",["exec",host+"-app-1","printenv","WORDPANE_LOCAL_SIMULATOR"],{encoding:"utf8"}).trim(),"1");
const sql=input=>execFileSync("docker",["exec","-i",host+"-postgres-1","psql","-XqAt","-v","ON_ERROR_STOP=1","-U","postgres","-d","wordpane"],{input,encoding:"utf8"}).trim();
const id=write?"qa-"+randomUUID():sql("select contact_id from lead where removed_from_funnel_at is null order by created_at desc limit 1");
assert.ok(id);
const output=process.env.VISUAL_DIR;
if (output) await mkdir(output,{recursive:true});
const browser=await chromium.launch({channel:"chrome"});
try {
  const ctx=await browser.newContext({serviceWorkers:"block",reducedMotion:"reduce",viewport:{width:1480,height:940}});
  await ctx.route("**/*",r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const login=await ctx.request.post(origin+"/api/auth/sign-in/email",{headers:{origin},data:{email:process.env.LOCAL_ADMIN_EMAIL,password:process.env.LOCAL_ADMIN_PASSWORD}});
  assert.equal(login.status(),200);
  const health=await(await ctx.request.get(origin+"/api/health")).json();
  console.log("CRM",health.version);
  if(write)sql(`begin;
    insert into contact(id,organization_id,name,wa_identity) select '${id}',id,'Gedália · Demonstração','${id}' from organization limit 1;
    insert into conversation(id,organization_id,contact_id,last_message_at,last_inbound_at,ai_enabled)
      select '${id}',organization_id,id,now(),now(),false from contact where id='${id}';
    insert into message(id,organization_id,conversation_id,direction,text)
      select '${id}',organization_id,id,'in','Podemos iniciar as campanhas na semana que vem?' from conversation where id='${id}';
    insert into lead (id,organization_id,contact_id,stage_id,deal_title,service_name,deal_cycle,amount_cents,currency,is_primary,next_action,next_due)
    select '${id}'||d.suffix,c.organization_id,c.id,(select id from pipeline_stage where organization_id=c.organization_id and kind=d.kind order by position,id limit 1),d.title,d.title,d.cycle,d.amount,'BRL',d.suffix='site',d.action,case when d.action is not null then now()+interval '1 day' end
    from contact c cross join (values ('site','Site institucional','won','once',350000,null::text),('host','Hospedagem','won','monthly',9900,null),('media','Gestão de redes sociais','open','monthly',120000,'Retomar a proposta')) d(suffix,title,kind,cycle,amount,action)
    where c.id='${id}'; commit;`);
  const p=await ctx.newPage();
  p.setDefaultTimeout(22000);
  const errors=[];
  p.on("pageerror",e=>errors.push(e.message.slice(0,180)));
  p.on("response",r=>{if(r.status()>=500)errors.push(new URL(r.url()).pathname+" "+r.status());});
  const url="/contatos/servicos?contato="+encodeURIComponent(id);
  const check=async(label,width=1480)=>{
    await p.setViewportSize({width,height:width===390?1100:1020});
    await p.evaluate(()=>document.fonts.ready);
    await p.waitForTimeout(280);
    const overflow=await p.evaluate(()=>[...document.querySelectorAll('main,section,h1')].filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>[e.nodeName,e.clientWidth,e.scrollWidth]));
    // Silence transient overlays for demo captures in the replica tab only.
    if(write && output){
      await p.mouse.move(3,3);
      await p.evaluate(()=>window.dispatchEvent(new CustomEvent("crm-alerts", { detail: {
        quiet:true,from:"00:00",to:"23:59",duration:"0",stacked:true,left:false,
        events:Object.fromEntries(["proposal","finance","incident","entry","review","task","mention","crmMention","followup","offer"]
          .map(k=>[k,{visible:false,sound:false,desktop:false}]))
      }})));
      await p.waitForTimeout(150);
    }
    if(output) await p.screenshot({path:join(output,label+"-"+width+".png")});
    assert.deepEqual(overflow,[],label+" "+JSON.stringify(overflow));
    console.log(label,width);
  };
  const visit=async path=>{
    const res=await p.goto(origin+path,{timeout:155000,waitUntil:"domcontentloaded"});
    assert.ok(res?.ok(),path+" "+res?.status());
    await p.locator("main h1").first().waitFor();
  };
  const hydrated=p.waitForRequest(r=>r.url().includes("/api/auth/get-session")||r.url().includes("/api/profile/first-access")||r.url().includes("/api/events"));
  await visit(url);
  await hydrated;
  if(write && output) await p.screenshot({path:join(output,"inicio.png")});
  await p.getByRole("link",{name:"Serviços e negócios",exact:true}).first().waitFor();
  if(write){
    await p.getByRole("button",{name:"Nova negociação",exact:true}).first().click();
    await p.getByRole("button",{name:"Criar negociação",exact:true}).first().waitFor({timeout:9000});
    if(output) await p.screenshot({path:join(output,"modal.png")});
    await p.getByLabel("Serviço ou produto").first().fill("Gestão de tráfego pago");
    await p.getByLabel("Valor (BRL)").fill("1500,00");
    await p.getByLabel("Tipo de cobrança").selectOption("monthly");
    await check("nova");
    const created=p.waitForResponse(r=>r.url().endsWith("/api/pipeline/leads")&&r.request().method()==="POST");
    await p.getByRole("button",{name:"Criar negociação",exact:true}).first().click();
    const res=await created;
    assert.ok(res.ok(),"criação "+res.status());
    await p.waitForURL("**/pipeline?**");
    await p.getByText("Gestão de tráfego pago",{exact:true}).first().waitFor({timeout:14000});
    await check("cartao");
    const deal=(await res.json()).id;
    const send=(path,data)=>ctx.request.post(origin+path,{headers:{origin},data});
    const retry=await send("/api/pipeline/leads",res.request().postDataJSON());
    assert.equal(retry.status(),200);
    assert.equal((await retry.json()).id,deal);
    const draft={contactId:id,title:"Plano de mídia",validUntil:"2031-01-15",dueDate:"2031-01-16",billingType:"PIX",
      items:[{name:"Gestão de tráfego",quantity:1,unitCents:150000}],visibleFields:[]};
    assert.equal((await send("/api/proposals",draft)).status(),409);
    assert.equal((await send("/api/proposals",{...draft,leadId:"inexistente"})).status(),409);
    assert.equal((await send("/api/proposals",{...draft,leadId:deal})).status(),201);
    const list=async leadId=>(await(await ctx.request.get(origin+"/api/proposals?contactId="+id+"&leadId="+leadId)).json()).proposals;
    assert.equal((await list(deal)).length,1);
    assert.equal((await list(id+"site")).length,0);
    console.log("Criação idempotente e proposta isolada por negócio OK");
    await visit(url);
    assert.equal(sql(`select count(*) from lead where contact_id='${id}'`),"4");
    assert.equal(sql(`select count(*) from lead where contact_id='${id}' and is_primary`),"1");
    assert.match(await p.locator("main").first().innerText(),/2\.700,00/);
  }
  for(const w of [1480,1024,390]) await check("carteira",w);
  await p.setViewportSize({width:1480,height:940});
  for(const tab of ["agenda","financeiro","historico","propostas","resultados"]){
    await visit(url+"&aba="+tab);
    await check(tab);
  }
  if(write){
    await visit(url+"&negocio="+id+"host");
    await check("servico");
    await p.getByText("Gerenciar serviço",{exact:true}).click();
    await p.getByLabel("Situação do serviço").selectOption("paused");
    await p.getByRole("button",{name:"Salvar situação"}).click();
    await p.getByText("Pausado",{exact:true}).first().waitFor();
    await p.getByRole("button",{name:"Compartilhar no portal"}).click();
    await p.getByText("Visível no portal",{exact:true}).first().waitFor();
    assert.equal(sql(`select count(*) from lead where contact_id='${id}' and portal_shared and service_state='paused'`),"1");
    assert.equal(sql(`begin;
      update lead set service_name='Nome em revisão' where id='${id}host';
      select count(*) from lead where contact_id='${id}' and portal_shared;
      rollback;`),"0");
    console.log("Visibilidade revogada automaticamente ao mudar o nome público OK");
    await visit(url+"&negocio="+id+"media");
    await p.getByRole("link",{name:"Abrir conversa",exact:true}).click();
    const selector=p.getByLabel("Negociação em contexto");
    await selector.waitFor({timeout:18000});
    await p.waitForFunction(expected=>document.querySelector('[aria-label="Negociação em contexto"]')?.value===expected,id+"media",{timeout:10000});
    assert.equal(await selector.inputValue(),id+"media");
    await selector.selectOption(id+"site");
    await p.waitForFunction(expected=>document.querySelector('[aria-label="Negociação em contexto"]')?.value===expected,id+"site");
    await check("conversa");
  }
  assert.deepEqual(errors,[]);
  console.log("OK");
 }catch(err){
  if (output && write) await browser.contexts()[0]?.pages()[0]?.screenshot({path:join(output,"falha.png")}).catch(()=>{});
  throw err;
}finally{await browser.close();}
