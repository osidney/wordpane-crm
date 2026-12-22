import { abrirAreaAgentes } from "./abrir-area-agentes.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { chromium } from "playwright";

const site = "http://127.0.0.1:3220";
const key = "qa-diag-" + randomUUID();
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
    { input, encoding: "utf8", timeout: 15000 },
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
  const page = await context.newPage();
  page.setDefaultTimeout(25000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const button = (name, within = page) =>
    within.getByRole("button", { name, exact: true });
  const click = async (name, within) => button(name, within).click();

  const shot = async (name) => {
    await page.waitForTimeout(350);
    if (process.env.CATALOG_SCREENSHOTS)
      await page.screenshot({
        path: process.env.CATALOG_SCREENSHOTS + "/" + name + ".png",
      });
  };
  const fit = async (area) => {
    const overflow = await area.evaluate(
      (el) => el.scrollWidth - el.clientWidth,
    );
    assert.ok(overflow < 2, "Excesso de largura de " + overflow + "px");
  };
  const main = page.getByRole("main").last();
  const agent = (id, name) => ({
    id,
    name,
    role: "Recepção",
    enabled: true,
    tone: "",
    model: "",
    instructions: "",
    knowledge: "",
    permissions: ["history"],
    cost: 0,
  });
  const group = (id, agents) => ({
    id,
    name: id,
    agents,
    goal: "",
    ruleIds: [],
    linkIds: [],
  });
  await page.route("https://gravatar.com/**", (route) => route.abort());
  await page.route("**/api/agent/team", async (route) => {
    if (route.request().method() !== "GET") {
      errors.push("Gravação inesperada");
      return route.abort();
    }
    const response = await route.fetch();
    const initial = await response.json();
    const config = {
      ...initial.config,
      agents: [
        {
          ...agent("clara", "Clara"),
          permissions: ["booking", "knowledge", "voice", "billing", "stage"],
          policy: { template: "clara", bookingNotice: 48 },
          instructions: "Teste sigiloso",
        },
        { ...agent("lia", "Lia"), policy: { template: "lia" } },
      ],
      groups: [group("Norte", ["lia", "clara"]), group("Sul", ["lia"])],
    };
    await route.fulfill({ response, json: { ...initial, config } });
  });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    await page.goto(site + "/agent");
    const post = page.waitForResponse(
      (r) => r.url() === site + "/api/agent/diagnostics",
    );
    await abrirAreaAgentes(page, "Desempenho", "Diagnóstico");
    const result = await post;
    assert.equal(result.status(), 200);
    assert.ok(!(await result.text()).includes("Teste sigiloso"));
    const area = page.getByRole("region", { name: "Diagnóstico dos agentes" });
    await area.getByText(/antecedência mínima do agente 48 h/).waitFor();
    await area.getByText("Avanço de etapa", { exact: false }).waitFor();
    await fit(area);
    await fit(main);
    await area
      .getByRole("heading", { name: "Diagnóstico da central" })
      .scrollIntoViewIfNeeded();
    await shot("diagnostico-" + width);
    await area.getByRole("checkbox").check();
    await area.getByRole("combobox").selectOption("lia");
    await area.getByRole("heading", { name: "Lia", exact: true }).waitFor();
    const get = page.waitForResponse(
      (r) => r.url() === site + "/api/agent/ranking",
    );
    await abrirAreaAgentes(page, "Desempenho", "Metas");
    const ranking = await get;
    assert.equal(ranking.status(), 200);
    assert.deepEqual((await ranking.json()).rows, []);
    await page.getByText(/Sem atividade registrada no período/).waitFor();
    await button("Editar metas").first().click();
    const dialog = page.getByRole("dialog");
    await dialog
      .getByRole("spinbutton", { name: "Respostas", exact: true })
      .fill("350");
    await click("Aplicar ao rascunho", dialog);
    await page.getByText("Meta · 350", { exact: true }).waitFor();
    await fit(main);
    await page
      .getByRole("heading", { name: "Metas mensais e desempenho" })
      .scrollIntoViewIfNeeded();
    await shot("metas-" + width);
    await click("Equipes");
    await page.getByText("1 exclusivos · 1 compartilhados").waitFor();
    await click("Descartar");
  }
  assert.deepEqual(errors, []);
  assert.equal(
    sql(
      `select count(*) from agent_team_version where organization_id='${org}'`,
    ),
    "0",
  );
  assert.equal(
    sql(`select count(*) from message where organization_id='${org}'`),
    "0",
  );
  console.log(
    "Diagnóstico e metas em 1440 e 390 px. Perfis fictícios no navegador e APIs reais locais, sem versão ou envio.",
  );
} finally {
  await Promise.race([
    browser?.close(),
    new Promise((resolve) => setTimeout(resolve, 3000).unref()),
  ]);
  sql(
    `delete from organization where id='${org}';delete from "user" where id='${user}';`,
  );
}
// O canal do Chrome pode continuar aberto após o encerramento do navegador.
// Só saímos com sucesso se todas as asserções e a limpeza terminaram.
process.exit(0);
