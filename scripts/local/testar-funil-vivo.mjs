import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { chromium } from "playwright";

const site = "http://127.0.0.1:3220";
const key = "qa-funil-vivo-" + randomUUID();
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
    permissions: ["stage"],
    policy: { template: "lia" },
  };
  const config = {
    enabled: true,
    agents: [
      agent,
      { ...agent, id: "caio", name: "Caio", policy: { template: "caio" } },
    ],
    links: [],
    rules: [
      {
        id: "r",
        agent: "lia",
        channel: "meta:local",
        funnel: "",
        stage: "",
        keywords: "",
        from: 0,
        until: 24,
        priority: 1,
        enabled: true,
      },
    ],
    channels: { "meta:local": "copilot" },
  };
  const id = key + "-chat";
  sql(`begin;
 insert into agent_profile(id,organization_id,enabled) values('${key}','${org}',true);
 insert into meta_credentials(id,organization_id,waba_id,phone_number_id,token_cipher,token_iv,token_tag) values('${key}','${org}','demo','local','mock','mock','mock');
 insert into sales_funnel(organization_id,id,name,is_default,ai_mode,ai_rules) values('${org}','principal','Principal',true,'automatic','[{"stageId":"${key}b","fields":["interesse"]}]')
 on conflict (organization_id,id) do update set ai_mode='automatic',ai_rules=excluded.ai_rules;
 insert into agent_team_version(organization_id,revision,actor,config) values('${org}',1,'${user}','${JSON.stringify(config)}');
 insert into contact(id,organization_id,name,wa_identity) values('${key}','${org}','Cliente de exemplo','${key}');
 insert into conversation(id,organization_id,contact_id,assignee_id,last_message_at,last_inbound_at,ai_enabled)
 values('${id}','${org}','${key}','${owner}',now(),now(),true);
 update contact set ficha='{"interesse":"Conhecer o produto"}' where id='${key}' and organization_id='${org}';
 insert into message(id,organization_id,conversation_id,direction,text) values('${key}','${org}','${id}','in','Quero conhecer o produto');
 insert into agent_turn(organization_id,id,revision,conversation_id,message_id,agent,label,mode,reason,state,stage,channel,result)
 values('${org}','${key}',1,'${id}','${key}','lia','Lia','copilot','Teste','pending','${key}a','meta:local','{"action":"stage","detail":"${key}b","reply":"Teste","summary":"Teste"}');
 insert into pipeline_stage(id,organization_id,name,position) values
 ('${key}a','${org}','Novo',0),('${key}b','${org}','Qualificação',1),('${key}c','${org}','Proposta',2);
 insert into contact(id,organization_id,name,wa_identity) values('${key}2','${org}','Mercado Aurora','${key}2');
 insert into lead(id,organization_id,contact_id,stage_id,position) values
 ('${key}','${org}','${key}','${key}a',1),('${key}2','${org}','${key}2','${key}b',0);
 commit;`);
  const stream = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/api/events" && r.ok(),
  );
  await page.goto(site + "/pipeline");
  const card = page.locator('[data-lead-id="' + key + '"]');
  await card.waitFor();
  await stream;
  assert.equal(await page.getByText(/Última automação/).count(), 0);
  // Somente a sugestão é simulada. A aprovação, o avanço e o evento são do CRM.
  const apply = () =>
    context.request.post(site + "/api/inbox/agent-turn", {
      headers: { origin: site },
      data: { op: "apply", id: key },
    });
  const res = await apply();
  assert.equal(res.status(), 200, await res.text());
  assert.equal((await apply()).status(), 409);
  await card.getByText("Novo → Qualificação").waitFor();
  await card.getByText(/Lia · IA/).waitFor();
  await card.locator('[style*="agent-portraits"]').waitFor();
  await page.getByText(/Agora · Lia/).waitFor();
  const response = await context.request.get(site + "/api/pipeline/board");
  const board = await response.json();
  assert.ok(!JSON.stringify(board).includes(agent.instructions));
  const lead = board.leads.find((l) => l.id === key);
  assert.equal(lead.stageId, key + "b");
  assert.equal(lead.moves[0].agent.name, "Lia");
  const shot = async (name) => {
    if (process.env.CATALOG_SCREENSHOTS)
      await page.screenshot({
        path: process.env.CATALOG_SCREENSHOTS + "/" + name + ".png",
      });
  };
  await shot("funil-vivo");
  await page
    .getByRole("button", { name: /Histórico/ })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Novo → Qualificação").waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("funil-vivo-celular");
  assert.ok(
    await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  );
  await page.keyboard.press("Escape");
  await page.reload();
  await card.waitFor();
  assert.equal(await page.getByText(/Agora · Lia/).count(), 0);
  sql(`begin;update lead set stage_id='${key}c' where id='${key}' and organization_id='${org}';
 insert into lead_stage_event(id,organization_id,lead_id,contact_id,from_stage_id,from_stage_name,to_stage_id,to_stage_name,source)
 values ('${key}2','${org}','${key}','${key}','${key}b','Qualificação','${key}c','Proposta','dueno');commit;`);
  await page.reload();
  await card.waitFor();
  assert.equal(await card.getByText(/Lia · IA/).count(), 0);
  assert.equal(
    sql(
      `select count(*) from message where organization_id='${org}' and direction='out'`,
    ),
    "0",
  );
  assert.deepEqual(errors, []);
  console.log(
    "Funil de demonstração com movimento aprovado pela API, evento SSE real, histórico e alteração manual validados. Nenhum envio.",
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
