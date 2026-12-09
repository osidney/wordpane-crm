import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { hashPassword } from "better-auth/crypto";
import { chromium } from "playwright";

const site = "http://127.0.0.1:3220";
const key = "qa-followup-" + randomUUID();
const org = key + "-org", user = key + "-user", owner = key + "-member";
const contact = key + "-contact", conversation = key + "-conversation", lead = key + "-lead", stage = key + "-stage";
const nextStage=key+"-next", alternateStage=key+"-alternate", alternateFunnel=key+"-funnel";
const email = key + "@example.test", password = randomUUID();
const sql = (input) => execFileSync("docker", [
  "compose","--env-file",".env.local-test","-f","docker-compose.local.yml",
  "exec","-T","postgres","psql","-qXAt","-v","ON_ERROR_STOP=1","-U","postgres","-d","wordpane",
],{input,encoding:"utf8"}).trim();

const cookieHeaders = (cookie) => ({origin:site,cookie,"content-type":"application/json"});
const passwordHash = await hashPassword(password);
let browser;
try {
  sql(`
    begin;
    insert into organization(id,name,slug) values('${org}','Follow-up · demonstração','${org}');
    insert into "user"(id,email,name,email_verified) values('${user}','${email}','Responsável de demonstração',true);
    insert into account(id,account_id,provider_id,user_id,password)
      values('${key}','${user}','credential','${user}','${passwordHash}');
    insert into member(id,organization_id,user_id,role) values('${owner}','${org}','${user}','owner');
    insert into settings_module(organization_id,module) values('${org}','followup'),('${org}','tasks'),('${org}','asaas');
    insert into sales_funnel(organization_id,id,name) values('${org}','principal','Funil comercial') on conflict do nothing;
    insert into pipeline_stage(id,organization_id,name,position) values('${stage}','${org}','Proposta enviada',0),('${nextStage}','${org}','Em negociação',1);
    insert into sales_funnel(organization_id,id,name) values('${org}','${alternateFunnel}','Renovações');
    insert into pipeline_stage(id,organization_id,name,position,funnel_id) values('${alternateStage}','${org}','Aguardando renovação',0,'${alternateFunnel}');
    insert into contact(id,organization_id,name,wa_identity) values('${contact}','${org}','Cliente fictício','${key}');
    insert into conversation(id,organization_id,contact_id,assignee_id,last_message_at)
      values('${conversation}','${org}','${contact}','${owner}',now());
    insert into message(id,organization_id,conversation_id,direction,text,status)
      values('${key}-out','${org}','${conversation}','out','Segue a proposta de exemplo. Deseja conferir os detalhes?','sent');
    commit;`);
  const login=await fetch(site+"/api/auth/sign-in/email",{method:"POST",headers:cookieHeaders(""),
    body:JSON.stringify({email,password})});
  assert.equal(login.status,200,"Login do responsável de teste");
  const raw=login.headers.getSetCookie();
  const cookie=raw.map(item=>item.split(";",1)[0]).join("; ");
  async function api(path,op) {
    return fetch(site+path,{headers:cookieHeaders(cookie),...(op ? {method:"POST",body:JSON.stringify(op)} : {})});
  }
  const read=async ()=>{
    const reply=await api("/api/follow-up?conversa="+conversation);
    assert.equal(reply.status,200,"Fila da conversa");
    return reply.json();
  };
  const awaitState=async (expected,title)=>{
    for(let retry=0;retry<45;retry++){
      const run=(await read()).rows.find(row=>row.state===expected && (!title || row.title===title));
      if(run) return run;
      await delay(850);
    }
    throw new Error("A fila não chegou ao estado "+expected+". Estado atual: "+(await read()).rows.map(row=>row.state).join(", "));
  };
  const create={op:"create",conversation,title:"Revisar proposta",steps:[{mode:"manual",hours:24,createTask:true}]};
  assert.equal((await api("/api/follow-up",{...create,steps:[{mode:"automatic",hours:24}]})).status,409,"Envio automático exige autorização");
  assert.equal((await api("/api/follow-up",create)).status,200,"Criação avulsa");
  assert.equal((await api("/api/follow-up",create)).status,409,"Uma cadência ativa por conversa");
  const [pending]=(await read()).rows;

  browser=await chromium.launch({channel:"chrome",headless:true});
  const context=await browser.newContext({viewport:{width:1440,height:1000}});
  await context.addCookies(raw.map(line=>{
    const [name,...value]=line.split(";",1)[0].split("=");
    return {name,value:value.join("="),url:site};
  }));
  const page=await context.newPage();
  await page.goto(site+"/follow-up");
  await page.getByRole("heading",{name:"Follow-up",exact:true}).waitFor();
  const tabs=page.getByRole("navigation",{name:"Follow-up",exact:true});
  const inventory=page.getByRole("heading",{name:"Automações de follow-up",exact:true});
  const editor=page.getByRole("heading",{name:"Construtor de follow-up",exact:true});
  await inventory.waitFor();
  assert.deepEqual(await tabs.getByRole("link").allTextContents().then(items=>items.map(item=>item.trim())),
    ["Construtor","Fila de retornos","Histórico"]);
  assert.equal(await tabs.getByRole("link",{name:"Construtor",exact:true}).getAttribute("aria-current"),"page");
  assert.equal(await editor.count(),0);
  await tabs.getByRole("link",{name:"Fila de retornos",exact:true}).click();
  await page.getByRole("heading",{name:"Revisar proposta",exact:true}).waitFor();
  await page.screenshot({path:".local-test/follow-up-desktop.png",fullPage:true});
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,"Layout móvel");
  await page.screenshot({path:".local-test/follow-up-mobile.png",fullPage:true});
  await tabs.getByRole("link",{name:"Histórico",exact:true}).click();
  await page.getByRole("heading",{name:"Retornos encerrados",exact:true}).waitFor();
  assert.equal(await tabs.getByRole("link",{name:"Histórico",exact:true}).getAttribute("aria-current"),"page");
  await page.goto(site+"/settings/modules/followup");
  await page.getByRole("heading",{name:"Follow-up",exact:true}).waitFor();
  assert.equal(await page.getByRole("button",{name:"Desativar módulo"}).count(),1);
  assert.equal(await page.getByRole("link",{name:"Abrir construtor"}).getAttribute("href"),"/follow-up?guia=cadencias");
  assert.doesNotMatch(await page.locator("main").innerText(),/Asaas|Cobrança automática|Lembretes de pagamento/i);
  await page.goto(site+"/settings/modules/asaas");
  await page.getByRole("heading",{name:"Cobranças Asaas",exact:true}).waitFor();
  assert.equal(await page.getByRole("link",{name:"Abrir construtor"}).count(),0);
  await page.goto(site+"/settings/modules");
  const manage=page.getByRole("link",{name:"Gerenciar Follow-up",exact:true});
  assert.equal(await manage.getAttribute("href"),"/follow-up?guia=cadencias");
  await manage.click();
  await inventory.waitFor();
  async function newAutomation(funnelId,stageId,title) {
    const start=page.getByRole("link",{name:"Nova automação",exact:true});
    assert.equal(await page.getByRole("form",{name:"Nova automação"}).count(),0);
    await start.click();
    await page.waitForURL(url=>url.searchParams.get("nova")==="1");
    await editor.waitFor();
    assert.equal(await inventory.count(),0);
    assert.equal(await page.getByRole("region",{name:"Fluxo visual"}).count(),0);
    const form=page.getByRole("form",{name:"Nova automação"});
    await form.getByRole("combobox",{name:/Funil da nova automação/}).selectOption(funnelId);
    await form.getByRole("combobox",{name:/Etapa da nova automação/}).selectOption(stageId);
    await form.getByRole("button",{name:"Configurar automação"}).click();
    await page.waitForURL(url=>url.searchParams.get("etapa")===stageId);
    await editor.waitFor();
    assert.equal(await inventory.count(),0);
    await page.getByLabel("Nome da cadência").fill(title);
    assert.equal(await form.count(),1);
    assert.equal(await form.getByRole("combobox",{name:/Etapa da nova automação/}).inputValue(),stageId);
  }
  await newAutomation(alternateFunnel,alternateStage,"Lembrar renovação");
  await page.getByRole("link",{name:"Alterar seleção",exact:true}).click();
  await page.waitForURL(url=>url.searchParams.get("nova")==="1" && !url.searchParams.has("etapa"));
  await page.getByRole("region",{name:"Fluxo visual"}).waitFor({state:"hidden"});
  await page.getByRole("button",{name:"Configurar automação",exact:true}).waitFor();
  assert.equal(await inventory.count(),0);
  await page.getByRole("link",{name:"Voltar às automações",exact:true}).click();
  await inventory.waitFor();
  await newAutomation(alternateFunnel,alternateStage,"Lembrar renovação");
  await page.getByRole("region",{name:"Fluxo visual"}).getByText("Aguardando renovação",{exact:true}).waitFor();
  await page.getByRole("button",{name:"Adicionar retorno"}).click();
  assert.equal(await page.getByLabel("Modo do retorno").inputValue(),"review");
  await page.getByLabel("Modo do retorno").selectOption("message");
  const text="Olá! Você gostaria de conversar sobre sua renovação?";
  await page.getByLabel("Mensagem do retorno 1").fill(text);
  await page.getByText("Prévia do texto",{exact:true}).click();
  await page.locator("details[open] p").filter({hasText:text}).waitFor();
  await page.getByRole("button",{name:"Adicionar retorno"}).click();
  await page.getByLabel("Modo do retorno").selectOption("manual");
  await page.getByRole("button",{name:"Mover retorno para cima"}).click();
  const flow=page.getByRole("region",{name:"Fluxo visual"});
  await flow.getByRole("button",{name:/Retorno 1 · Manual/}).waitFor();
  await flow.getByRole("button",{name:/Retorno 2 · Mensagem automática/}).click();
  assert.equal(await page.getByLabel("Mensagem do retorno 2").inputValue(),text);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,"Construtor no celular");
  await page.evaluate(()=>document.querySelector("main")?.scrollIntoView({block:"start"}));
  await page.screenshot({path:".local-test/construtor-followup-mobile.png",fullPage:true});
  await page.setViewportSize({width:1440,height:1100});
  await flow.locator('li [draggable="true"]').nth(1).dragTo(flow.locator("li").first());
  await flow.getByRole("button",{name:/Retorno 1 · Mensagem automática/}).waitFor();
  await page.getByRole("button",{name:"Mover retorno para baixo"}).click();
  await flow.getByRole("button",{name:/Retorno 1 · Manual/}).waitFor();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await page.getByRole("form",{name:"Nova automação"}).evaluate(form =>
    form.getBoundingClientRect().top < document.querySelector('input[name="cadence-name"]').getBoundingClientRect().top),true);
  await page.screenshot({path:".local-test/construtor-followup-desktop.png",fullPage:true});
  await page.getByRole("button",{name:"Ativar cadência",exact:true}).click();
  await page.getByText("Cadência salva para novas entradas nesta etapa.",{exact:true}).waitFor();
  assert.equal(sql(`select steps->1->>'message' from followup_rule where organization_id='${org}' and stage_id='${alternateStage}';`),text);
  assert.equal(sql(`select steps->0->>'mode' from followup_rule where organization_id='${org}' and stage_id='${alternateStage}';`),"manual");
  assert.equal((await api("/api/follow-up",{op:"rule",funnel:"principal",stage:alternateStage,title:"Alvo incorreto",
    steps:[{mode:"manual",hours:24}]})).status,409,"A etapa precisa pertencer ao funil selecionado");
  assert.equal((await api("/api/follow-up",{op:"rule",funnel:alternateFunnel,stage:alternateStage,title:"Não sobrescrever",
    steps:[{mode:"manual",hours:24}]})).status,409,"Uma nova cadência não sobrescreve a regra existente");

  async function backToList() {
    await page.getByRole("link",{name:"Voltar às automações",exact:true}).click();
    await inventory.waitFor();
    assert.equal(await editor.count(),0);
  }
  const automation=title=>page.getByRole("link",{name:"Editar automação "+title,exact:true});
  const activate=async title=>{
    await page.getByRole("button",{name:"Ativar cadência",exact:true}).click();
    await page.getByText("Cadência salva para novas entradas nesta etapa.",{exact:true}).waitFor();
    await backToList();
    await automation(title).waitFor();
  };
  await backToList();
  await newAutomation("principal",stage,"Retomar oportunidade");
  await page.getByRole("button",{name:"Adicionar retorno"}).click();
  await page.getByRole("button",{name:"Adicionar retorno"}).click();
  await page.getByLabel("Modo do retorno").selectOption("manual");
  await activate("Retomar oportunidade");
  await newAutomation("principal",nextStage,"Revisar negociação");
  await page.getByRole("button",{name:"Adicionar retorno"}).click();
  await page.getByLabel("Modo do retorno").selectOption("manual");
  await activate("Revisar negociação");
  assert.equal(sql(`select count(*) from followup_rule where organization_id='${org}' and active;`),"3");
  const filter=page.getByRole("combobox",{name:/Filtrar automações por funil/});
  await filter.selectOption("principal");
  await page.waitForURL(url=>url.searchParams.get("funil")==="principal");
  await automation("Lembrar renovação").waitFor({state:"hidden"});
  assert.equal(await page.getByRole("link",{name:/Editar automação/}).count(),2);
  await automation("Retomar oportunidade").click();
  await editor.waitFor();
  assert.equal(await inventory.count(),0);
  await page.reload();
  await editor.waitFor();
  assert.equal(await page.getByLabel("Nome da cadência").inputValue(),"Retomar oportunidade");
  await backToList();
  assert.equal(await filter.inputValue(),"principal");
  await filter.selectOption("");
  await page.waitForURL(url=>!url.searchParams.has("funil"));
  await automation("Lembrar renovação").waitFor();
  assert.equal(await page.getByRole("link",{name:/Editar automação/}).count(),3);
  await page.screenshot({path:".local-test/followup-varias-automacoes.png",fullPage:true});

  sql(`update followup_run set due_at=now()-interval '1 minute' where id='${pending.id}' and organization_id='${org}';`);
  const due=await awaitState("action");
  assert.match(due.detail,/Tarefa vinculada criada/);
  assert.equal(sql(`select count(*) from crm_task where organization_id='${org}';`),"1");
  const reminders=await (await api("/api/pipeline/action-reminders")).json();
  assert.ok(reminders.some(row=>row.kind==="followup" && row.id===pending.id));
  assert.equal((await api("/api/follow-up",{op:"complete",id:pending.id})).status,200);
  assert.equal((await read()).rows.length,0);

  const auto={...create,steps:[{mode:"automatic",hours:24}]};
  assert.equal((await api("/api/follow-up",{op:"permission",conversation,allowed:true})).status,200);
  assert.equal((await api("/api/follow-up",auto)).status,200);
  const [pendingAuto]=(await read()).rows;
  sql(`update conversation set ai_enabled=false,handoff_at=now() where organization_id='${org}' and id='${conversation}';
    update followup_run set due_at=now()-interval '1 minute' where id='${pendingAuto.id}' and organization_id='${org}';`);
  const human=await awaitState("action");
  assert.match(human.detail,/atendimento humano/);
  assert.equal((await api("/api/follow-up",{op:"stop",id:human.id})).status,200);

  sql(`
    insert into lead(id,organization_id,contact_id,stage_id,next_owner) values('${lead}','${org}','${contact}','${stage}','${owner}');
    insert into lead_stage_event(id,organization_id,contact_id,lead_id,to_stage_id,to_stage_name)
      values('${key}-stage-event','${org}','${contact}','${lead}','${stage}','Proposta enviada');`);
  const enrolled=await awaitState("pending");
  assert.equal(enrolled.steps.length,2);
  assert.equal(enrolled.title,"Retomar oportunidade");
  sql(`update lead set stage_id='${nextStage}' where id='${lead}' and organization_id='${org}';
    insert into lead_stage_event(id,organization_id,contact_id,lead_id,from_stage_id,to_stage_id,to_stage_name)
      values('${key}-stage-next','${org}','${contact}','${lead}','${stage}','${nextStage}','Em negociação');`);
  const next=await awaitState("pending","Revisar negociação");
  assert.equal(sql(`select state from followup_run where organization_id='${org}' and id='${enrolled.id}';`),"stopped");
  sql(`update lead set stage_id='${alternateStage}' where id='${lead}' and organization_id='${org}';
    insert into lead_stage_event(id,organization_id,contact_id,lead_id,from_stage_id,to_stage_id,to_stage_name)
      values('${key}-stage-alternate','${org}','${contact}','${lead}','${nextStage}','${alternateStage}','Aguardando renovação');`);
  const renewal=await awaitState("pending","Lembrar renovação");
  assert.equal(sql(`select state from followup_run where organization_id='${org}' and id='${next.id}';`),"stopped");
  sql(`insert into message(id,organization_id,conversation_id,direction,text)
      values('${key}-in','${org}','${conversation}','in','Obrigado, vamos conversar sobre a proposta.');
    update conversation set last_inbound_at=now() where organization_id='${org}' and id='${conversation}';`);
  for (let retry=0;retry<45 && (await read()).rows.length;retry++) await delay(850);
  assert.equal((await read()).rows.length,0);
  assert.equal(sql(`select state from followup_run where organization_id='${org}' and id='${renewal.id}';`),"stopped");
  assert.equal(sql(`select count(*) from message where organization_id='${org}' and direction='out';`),"1");
  console.log("Follow-up validado: acesso pelo catálogo, três automações em dois funis, filtro, edição, troca de etapa e encerramento ao responder.");
} finally {
  await browser?.close();
  sql(`delete from organization where id='${org}'; delete from "user" where id='${user}';`);
}
