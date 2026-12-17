import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { chromium } from "playwright";

const site = "http://127.0.0.1:3220";
const key = "qa-atendimento-" + randomUUID();
const org = key + "-org",
  user = key + "-user",
  owner = key + "-member";
const email = key + "@example.test",
  password = randomUUID();
const sql = (input) =>
  execFileSync(
    "docker",
    [
      "compose",
      "--env-file",
      process.argv[2] ?? ".env.local-test",
      "-f",
      "docker-compose.local.yml",
      "exec",
      "-T",
      "postgres",
      "psql",
      "-qXAt",
      "-v",
      "ON_ERROR_STOP=1",
      "-U",
      "postgres",
      "-d",
      "wordpane",
    ],
    { input, encoding: "utf8" },
  ).trim();

const cookieHeaders = (cookie) => ({
  origin: site,
  cookie,
  "content-type": "application/json",
});
const passwordHash = await hashPassword(password);
let browser;
try {
  sql(`
    begin;
    insert into organization(id,name,slug) values('${org}','Estúdio Aurora','${org}');
    insert into "user"(id,email,name,email_verified) values('${user}','${email}','Responsável de demonstração',true);
    insert into account(id,account_id,provider_id,user_id,password)
      values('${key}','${user}','credential','${user}','${passwordHash}');
    insert into member(id,organization_id,user_id,role) values('${owner}','${org}','${user}','owner');
    commit;`);
  const login = await fetch(site + "/api/auth/sign-in/email", {
    method: "POST",
    headers: cookieHeaders(""),
    body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 200, "Login do responsável de teste");
  const raw = login.headers.getSetCookie();
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  await context.addCookies(
    raw.map((line) => {
      const [name, ...value] = line.split(";", 1)[0].split("=");
      return { name, value: value.join("="), url: site };
    }),
  );
  await context.route("https://gravatar.com/**", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="#174f43"/><text x="40" y="52" font-family="sans-serif" font-size="32" text-anchor="middle" fill="white">RD</text></svg>',
    }),
  );
  const page = await context.newPage();
  page.setDefaultTimeout(25000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const agent = {
    id: "lia",
    name: "Lia",
    role: "Comercial",
    enabled: true,
    model: "",
    knowledge: "",
    tone: "",
    instructions: "não exibir instruções",
    cost: 0,
    permissions: [],
    policy: { template: "lia" },
  };
  const config = {
    enabled: true,
    agents: [
      agent,
      { ...agent, id: "caio", name: "Caio", policy: { template: "caio" } },
    ],
    links: [],
    rules: [],
    channels: { "meta:local": "auto" },
  };
  const id = key + "-chat";
  sql(`begin;
 insert into agent_profile(id,organization_id,enabled) values('${key}','${org}',true);
 insert into meta_credentials(id,organization_id,waba_id,phone_number_id,token_cipher,token_iv,token_tag) values('${key}','${org}','demo','local','mock','mock','mock');
 insert into agent_team_version(organization_id,revision,actor,config) values('${org}',1,'${user}','${JSON.stringify(config)}');
 insert into contact(id,organization_id,name,wa_identity) values('${key}','${org}','Cliente de exemplo','${key}');
 insert into conversation(id,organization_id,contact_id,assignee_id,last_message_at,last_inbound_at,ai_enabled)
 values('${id}','${org}','${key}','${owner}',now(),now(),true);
 insert into message(id,organization_id,conversation_id,direction,text,status,origin,ai_generated,agent_trace,feedback_operator_id,created_at) values
 ('${key}0','${org}','${id}','out','Oi, tudo bem?','sent','operator',false,null,'${owner}',now()-interval '6 minutes'),
 ('${key}1','${org}','${id}','in','Gostaria de informações','sent','operator',false,null,null,now()-interval '5 minutes'),
 ('${key}2','${org}','${id}','out','Você procura qual serviço?','sent','ai',true,'{"agentId":"caio","agent":"Caio","model":"local","profile":"1"}',null,now()-interval '4 minutes'),
 ('${key}3','${org}','${id}','in','Quero saber mais sobre o CRM','sent','operator',false,null,null,now()-interval '3 minutes'),
 ('${key}4','${org}','${id}','out','Podemos marcar uma demonstração?','sent','ai',true,'{"agentId":"lia","agent":"Lia","model":"local","profile":"1"}',null,now()-interval '1 minute');
 insert into agent_turn(organization_id,id,revision,conversation_id,message_id,agent,label,mode,reason,state,stage,channel,result,sent_at,created_at) values
 ('${org}','${key}a',1,'${id}','${key}1','caio','Caio','auto','Teste','sent','','meta:local','{}',now()-interval '4 minutes',now()-interval '5 minutes'),
 ('${org}','${key}b',1,'${id}','${key}3','lia','Lia','auto','Teste','sent','','meta:local','{"routing":{"previousTurn":"${key}a"}}',now()-interval '1 minute',now()-interval '3 minutes');
 commit;`);
  const response = await context.request.get(
    site + "/api/conversations?include=adiadas&care=1",
  );
  assert.equal(response.status(), 200);
  const payload = await response.json();
  assert.equal(payload.care?.turns[id]?.agent, "lia");
  assert.equal(payload.care.transfers[id][0].from, "Caio");
  assert.equal(payload.care.turns[id].at, payload.care.transfers[id][0].at);
  assert.ok(!JSON.stringify(payload).includes(agent.instructions));
  const shot = async (name) => {
    if (process.env.CATALOG_SCREENSHOTS)
      await page.screenshot({
        path: process.env.CATALOG_SCREENSHOTS + "/" + name + ".png",
      });
  };
  await page.goto(site + "/inbox?conversation=" + id);
  const trigger = page.getByRole("button", { name: /Atendimento · Lia/ });
  await trigger.waitFor();
  await page
    .getByText("Responsável de demonstração · Equipe", { exact: true })
    .first()
    .waitFor();
  await shot("atendimento");
  await trigger.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText(/Caio → Lia/).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("historico");
  assert.ok(
    await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  );
  await page.keyboard.press("Escape");
  await shot("conversa");
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  );
  sql(
    `update conversation set handoff_at=now(),ai_enabled=false where organization_id='${org}' and id='${id}';`,
  );
  await page.reload();
  await page
    .getByRole("button", {
      name: /Atendimento · Responsável de demonstração · IA pausada/,
    })
    .waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Caixa verificada em 1440 e 390 px com responsável, IA, pausa e troca confirmada.",
  );
} finally {
  sql(
    `delete from organization where id='${org}'; delete from "user" where id='${user}';`,
  );
  await Promise.race([
    browser?.close(),
    new Promise((resolve) => setTimeout(resolve, 3000).unref()),
  ]);
}
// Chrome pode manter o processo ativo após as verificações e a limpeza.
process.exit(0);
