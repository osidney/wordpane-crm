import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { chromium } from "playwright";

const site = "http://127.0.0.1:3220";
const key = "qa-primeiro-acesso-" + randomUUID();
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
  await context.route("**/*", route => new URL(route.request().url()).origin === site
    ? route.continue() : route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const button = name => page.getByRole("button", {name, exact:true});
  const steps = page.getByRole("navigation", {name:"Primeiros passos"});
  const progress = () => sql(`select status from onboarding_progress where organization_id='${org}' and user_id='${user}'`);
  await page.goto(site+"/meu-dia");
  await steps.waitFor();
  if (process.env.QA_OUTPUT) await page.locator("dialog[open]").screenshot({path:process.env.QA_OUTPUT+"/primeiro-acesso.png"});
  assert.equal(progress(),"started");
  await button("Continuar depois").click();
  await steps.waitFor({state:"hidden"});
  assert.equal(progress(),"later");
  await page.reload();
  await button("Retomar primeiros passos").click();
  await steps.getByText("Funil de vendas").click();
  await button("Ver na tela").click();
  await page.waitForURL(site+"/pipeline");
  await button("Avançar").waitFor();
  for(let i=0;i<6 && await button("Avançar").isVisible();i++) await button("Avançar").click();
  await button("Concluir tour").click();
  await steps.waitFor();
  assert.equal(sql(`select 'pipeline'=any(completed) from onboarding_progress where organization_id='${org}' and user_id='${user}'`),"t");
  await button("Dispensar").click();
  await steps.waitFor({state:"hidden"});
  assert.equal(progress(),"dismissed");
  await page.setViewportSize({width:390,height:844});
  await page.goto(site+"/meu-dia");
  await button("Abrir menu").click();
  await button("Central de ajuda").click();
  await page.getByLabel("Como posso ajudar?").fill("Como importar contatos?");
  await button("Buscar guia").click();
  if (process.env.QA_OUTPUT) {
    await page.locator("dialog[open]").screenshot({path:process.env.QA_OUTPUT+"/ajuda-mobile.png"});
  }
  await button("Abrir tour").click();
  await page.waitForURL(site+"/contacts");
  await button("Pausar tour").click();
  await button("Abrir menu").click();
  await button("Central de ajuda").click();
  await button("Retomar tour").click();
  await button("Pausar tour").click();
  assert.deepEqual(errors,[]);
  console.log("Primeiro acesso, adiamento, conclusão de etapa, dispensa e retomada mobile verificados.");
} finally {
  await Promise.race([browser?.close(), new Promise(resolve => setTimeout(resolve,3000).unref())]);
  sql(`delete from organization where id='${org}'; delete from "user" where id='${user}';`);
}
