import { abrirAreaAgentes } from "./abrir-area-agentes.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { chromium } from "playwright";

const site = "http://127.0.0.1:3220";
const key = "qa-creator-" + randomUUID();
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
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const button = (name, within = page) =>
    within.getByRole("button", { name, exact: true });
  const click = async (name, within) => button(name, within).click();

  const shot = async (name) => {
    await page.waitForTimeout(350);
    if (process.env.CREATOR_SCREENSHOTS)
      await page.screenshot({
        path: process.env.CREATOR_SCREENSHOTS + "/" + name + ".png",
      });
  };
  const fit = async (area) => {
    const overflow = await area.evaluate(
      (el) => el.scrollWidth - el.clientWidth,
    );
    assert.ok(overflow < 2, "Excesso de largura de " + overflow + "px");
  };
  const main = page.getByRole("main").last();
  const plan = {
    name: "Visitas",
    goal: "Organizar visitas de imóveis",
    specialists: [
      {
        slug: "clara",
        keywords: "visita,marcar",
        reason: "Organizar a agenda de visitas.",
      },
    ],
    examples: ["Olá", "Quero marcar uma visita", "Quero um atendente"],
  };
  let suggestions = 0;
  await page.route("**/api/agent/team-intelligence", async (route) => {
    assert.equal(route.request().method(), "POST");
    suggestions++;
    if (suggestions % 2)
      return route.fulfill({
        status: 422,
        json: { error: { message: "Provedor indisponível para teste." } },
      });
    return route.fulfill({ json: plan });
  });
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
  const metrics = (agent, sent) => ({
    agent,
    sent,
    threads: 8,
    turns: 10,
    failed: 0,
    pending: 0,
    human: 1,
    qualified: 2,
    proposals: 2,
    received: 1,
    booked: 1,
    won: 2,
    closed: 3,
    cost: "0.4",
    unpriced: 1,
    satisfaction: "5",
    seconds: "7",
  });
  await page.route("**/api/agent/team", async (route) => {
    if (route.request().method() !== "GET") {
      errors.push("Tentativa de gravação");
      return route.abort();
    }
    const response = await route.fetch();
    assert.equal(response.status(), 200);
    const original = await response.json();
    await route.fulfill({
      response,
      json: {
        ...original,
        config: {
          ...original.config,
          agents: [agent("m1", "Mari"), agent("m2", "Téo")],
          groups: [group("Norte", ["m1", "m2"]), group("Sul", ["m2"])],
        },
        metrics: [metrics("m1", 7), metrics("m2", 70)],
      },
    });
  });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    await page.goto(site + "/agent");
    await abrirAreaAgentes(page, "Equipes", "Criador e análise");
    const performance = page
      .getByRole("heading", { name: "Resultados dos integrantes" })
      .locator("xpath=ancestor::section[1]");
    await performance.getByText("Custo parcial.", { exact: false }).waitFor();
    await performance
      .getByText("Téo · Compartilhado", { exact: false })
      .waitFor();
    assert.equal(
      await performance
        .getByText("Envios", { exact: true })
        .first()
        .locator("..")
        .locator("strong")
        .innerText(),
      "7",
    );
    await performance.locator("summary").first().click();
    await fit(performance);
    await performance.scrollIntoViewIfNeeded();
    await shot("indicadores-" + width);
    const input = page.getByLabel("Como a empresa atende os clientes?");
    await input.fill("Teste");
    assert.ok(await button("Sugerir equipe").isDisabled());
    await input.fill(
      "Sou de uma imobiliária. Quero ajuda para agendar visitas.",
    );
    await click("Sugerir equipe");
    await page.getByText("Provedor indisponível para teste.").waitFor();
    await click("Sugerir equipe");
    await page.getByLabel("Nome da equipe").fill("Visitas locais");
    await page.getByText("Organizar a agenda de visitas.").waitFor();
    await fit(main);
    await button("Adicionar ao rascunho").scrollIntoViewIfNeeded();
    await shot("sugestao-" + width);
    await click("Adicionar ao rascunho");
    await page
      .getByText("Sem atividade registrada para estes integrantes no período.")
      .waitFor();
    await click("Simular percurso");
    await page.getByText("1 · Atlas", { exact: true }).waitFor();
    await page.getByText("2 · Clara", { exact: true }).waitFor();
    await page.getByText("3 · Equipe humana", { exact: true }).waitFor();
    await fit(main);
    await shot("percurso-" + width);
    await click("Descartar");
    console.log("Rascunho descartado", width);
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
  }
  assert.equal(suggestions, 4);
  assert.deepEqual(errors, []);
  console.log(
    "Criador, erro de IA, percurso e métricas sem duplicação validados em 1440 e 390 px. Provedor simulado, nenhuma publicação ou mensagem.",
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
