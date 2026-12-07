import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { chromium, expect } from "playwright/test";

const base = "http://127.0.0.1:3220";
const origin = { origin: base };
const docker = (container, ...args) => execFileSync("docker", ["exec",container,...args], { encoding:"utf8" }).trim();
assert.equal(docker("wordpane-crm-local-app-1","printenv","WORDPANE_LOCAL_SIMULATOR"),"1");
assert.equal((await (await fetch(base+"/api/health")).json()).version,"2.12.1-br.92");
const sql = (query) => docker("wordpane-crm-local-postgres-1","psql","-qAt","-v","ON_ERROR_STOP=1","-U","postgres","-d","wordpane","-c",query);
const org = sql("select id from organization");
assert.match(org,/^[\w-]+$/);
assert.equal(sql("select base_url from uazapi_credentials where account_key='principal' and connected"),"https://wordpane-demo.uazapi.com");
assert.ok(process.env.UAZ_SIM_TOKEN,"Token do WhatsApp simulado");
const browser = await chromium.launch({ channel:"chrome" });
const context = await browser.newContext({ baseURL:base, timezoneId:"America/Sao_Paulo" });
const suffix = randomUUID();
const contacts = ["primary","other","cancel","old"].map(role=>`qa-feedback-${role}-${suffix}`);
const chats = contacts.map(contact=>contact+"-chat");
const phones = contacts.map((_,index)=>"5511907"+((Date.now()+index)%1000000).toString().padStart(6,"0"));
const before = sql(`select config::text from support_feedback_settings where organization_id='${org}'`);
const post = (path,data) => context.request.post(path,{headers:origin,data});
const assertResponse = async (response,status) => assert.equal(typeof response.status === "function" ? response.status() : response.status,status,await response.text());
const close = (chat, archived, requestFeedback = false) => post("/api/inbox/archive",{conversationId:chat,archived,requestFeedback});
const hasModule = sql(`select count(*) from settings_module where organization_id='${org}' and module='feedback'`) === "1";
const day = new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const reportUrl = "/api/analytics/feedback?from="+day+"&to="+day;
const report = async () => {
  const response = await context.request.get(reportUrl);
  await assertResponse(response,200);
  return response.json();
};
const vote = async (phone,id,score) => {
  const response = await fetch(base+"/api/webhooks/uazapi/"+org,{method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({token:process.env.UAZ_SIM_TOKEN,EventType:"messages",message:{
      messageid:randomUUID(),chatid:phone+"@s.whatsapp.net",fromMe:false,messageType:"ListResponseMessage",
      buttonOrListid:`wp-csat-${id}-${score}`,messageTimestamp:Date.now(),text:`Nota ${score}`,
    }})});
  await assertResponse(response,204);
};

try {
  const auth = await post("/api/auth/sign-in/email",{email:process.env.LOCAL_ADMIN_EMAIL,password:process.env.LOCAL_ADMIN_PASSWORD});
  await assertResponse(auth,200);
  const {user} = await auth.json();
  const member = sql(`select id from member where user_id='${user.id}' and organization_id='${org}'`);
  assert.match(member,/^[\w-]+$/);

  const page = await context.newPage();
  await page.goto("/settings/modules/feedback");
  if (!hasModule) await page.getByRole("button",{name:"Ativar módulo",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Pesquisa no WhatsApp"})).toBeVisible();
  const settings = {automatic:false,automaticConnections:[],delayMinutes:10,cooldownHours:24,
    question:"Como você avalia o atendimento que recebeu?",templateId:""};
  await assertResponse(await post("/api/feedback",{action:"settings",config:settings}),200);

  for (let i=0; i<contacts.length; i++) {
    sql(`insert into contact(id,organization_id,wa_identity,phone,name)
      values('${contacts[i]}','${org}','${phones[i]}','${phones[i]}','Avaliação QA ${i}');
      insert into conversation(id,organization_id,contact_id,last_inbound_at)
      values('${chats[i]}','${org}','${contacts[i]}',now() - interval '${i===3 ? "25 hours" : "1 minute"}')`);
  }

  await page.goto("/inbox?conversation="+chats[0]);
  const response = await post("/api/conversations/"+chats[0]+"/messages",{text:"Atendimento de demonstração concluído."});
  await assertResponse(response,200);
  const {messageId} = await response.json();
  assert.equal(sql(`select feedback_operator_id from message where id='${messageId}'`),member);
  const details=page.getByRole("heading",{name:"Detalhes",exact:true});
  const show=page.getByRole("button",{name:"Mostrar detalhes",exact:true});
  await details.or(show).first().waitFor();
  if (await show.isVisible()) await show.click();
  await page.getByText("Gerenciar conversa",{exact:true}).click();
  const request=page.waitForResponse(response=>response.url()===base+"/api/inbox/archive" && response.request().method()==="POST");
  await page.getByRole("button",{name:"Fechar e pedir avaliação",exact:true}).click();
  const closed=await request;
  assert.equal((await closed.json()).feedback,"queued");

  await expect.poll(()=>sql(`select state from support_feedback where conversation_id='${chats[0]}'`),
    {timeout:20000}).toBe("sent");
  const id=sql(`select id from support_feedback where conversation_id='${chats[0]}'`);
  const simulation=JSON.parse(docker("wordpane-crm-local-simulador-1","cat","/data/simulacao.json"));
  const invitation=simulation.messages.find(message=>message.number===phones[0] && message.choices.some(choice=>choice.includes("wp-csat-"+id)));
  assert.equal(invitation.choices.filter(choice=>choice.includes("wp-csat-"+id)).length,5);
  const link=invitation.text.match(/http:\/\/127\.0\.0\.1:3220\/avaliar\/[\w.-]+/)[0];

  await vote(phones[1],id,3);
  assert.equal(sql(`select score from support_feedback where id='${id}'`),"");
  await vote(phones[0],id,2);
  await vote(phones[0],id,5);
  assert.equal(sql(`select score from support_feedback where id='${id}'`),"2");
  assert.equal(sql(`select archived from conversation where id='${chats[0]}'`),"t");
  assert.equal(sql(`select count(*) from message where conversation_id='${chats[0]}' and direction='in'`),"0");

  const publicContext=await browser.newContext();
  const publicPage=await publicContext.newPage();
  assert.equal((await publicPage.goto(link.replace(/.$/,value=>value==="a"?"b":"a"))).status(),404);
  await publicPage.goto(link);
  await expect(publicPage.getByText("Sua nota foi 2 de 5.")).toBeVisible();
  await publicPage.getByLabel("Comentário opcional").fill("Poderiam retornar mais rápido.");
  await publicPage.getByRole("button",{name:"Enviar comentário",exact:true}).click();
  await expect(publicPage.getByRole("heading",{name:"Obrigado pela avaliação!"})).toBeVisible();
  await publicContext.close();

  await page.goto("/results?tab=feedback");
  await expect(page.getByRole("heading",{name:"Satisfação no atendimento"})).toBeVisible();
  await expect(page.getByText("Poderiam retornar mais rápido.",{exact:true})).toBeVisible();
  const data=await report();
  const item=data.rows.find(row=>row.id===id);
  assert.equal(item.name,user.name);
  assert.equal(item.kind,"human");
  assert.equal(item.score,2);
  const review=page.locator("article").filter({hasText:"Poderiam retornar mais rápido."});
  await review.getByRole("button",{name:"Registrar retorno",exact:true}).click();
  await review.getByRole("textbox").fill("Cliente recebeu um retorno da equipe.");
  await review.getByRole("button",{name:"Salvar retorno",exact:true}).click();
  await expect(review.getByText("Retorno registrado · Cliente recebeu um retorno da equipe.")).toBeVisible();

  await assertResponse(await post("/api/feedback",{action:"settings",config:{...settings,automatic:true}}),200);
  for (const index of [2,3]) sql(`insert into message(id,organization_id,conversation_id,direction,origin,ai_generated,status,text)
    values('${chats[index]}-ai','${org}','${chats[index]}','out','ai',true,'sent','Resposta simulada')`);
  assert.equal((await (await close(chats[2],true)).json()).feedback,"queued");
  await assertResponse(await close(chats[2],false),200);
  assert.equal(sql(`select state from support_feedback where conversation_id='${chats[2]}'`),"cancelled");
  assert.equal((await (await close(chats[3],true,true)).json()).feedback,"queued");
  await expect.poll(()=>sql(`select state from support_feedback where conversation_id='${chats[3]}'`),
    {timeout:20000}).toBe("failed");
  console.log("OK: ativação, lista e vínculo, voto único, escopo, link público, comentário, Resultados, retorno, reabertura e janela expirada.");
} finally {
  sql(`delete from contact where id in (${contacts.map(id=>"'"+id+"'").join(",")}) and organization_id='${org}'`);
  if (before) {
    const value = Buffer.from(before).toString("hex");
    sql(`update support_feedback_settings set config=convert_from(decode('${value}','hex'),'UTF8')::jsonb where organization_id='${org}'`);
  } else sql(`delete from support_feedback_settings where organization_id='${org}'`);
  if (!hasModule) sql(`delete from settings_module where organization_id='${org}' and module='feedback'`);
  await browser.close();
}
