import { abrirAreaAgentes } from "./abrir-area-agentes.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { chromium } from "playwright";

const site = "http://127.0.0.1:3220";
const key = "qa-aprendizado-" + randomUUID();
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
    await route.fulfill({
      response,
      json: { ...initial, config, revision: 4 },
    });
  });
  let reviewed = false;
  let attempts = 0;
  const question = "Qual é o valor da consulta?";
  const suggestion = {
    turn_id: "t",
    agent: "clara",
    source: "correction",
    state: "pending",
    revision: 3,
    created_at: new Date().toISOString(),
    repeats: 1,
    question,
    original: "Vou transferir.",
    correction: "Confirme a especialidade antes de consultar a tabela.",
    reason: "Transferência prematura",
    trail: [],
  };
  await page.route("**/api/agent/learning*", async (route) => {
    const req = route.request();
    if (req.method() === "GET")
      return route.fulfill({
        json: {
          stats: {
            pending: reviewed ? 0 : 1,
            rejected: 0,
            reverted: 0,
            approved: Number(reviewed),
            tested: 0,
            passed: 0,
          },
          rows: reviewed ? [] : [suggestion],
          more: false,
        },
      });
    const body = req.postDataJSON();
    if (body.op === "test") {
      const passed = ++attempts > 1;
      const sample = {
        question,
        before: suggestion.original,
        after: "Qual especialidade você busca?",
        beforeScore: 75,
        afterScore: passed ? 94 : 65,
        ok: passed,
        assessment: passed
          ? "A pergunta evita uma transferência sem necessidade."
          : "Revise o atendimento.",
      };
      return route.fulfill({
        json: {
          run: {
            id: key,
            revision: 4,
            at: new Date().toISOString(),
            minimum: 70,
            passed,
            text: body.text,
            cases: [sample],
          },
        },
      });
    }
    if (
      body.op === "review" &&
      body.state === "approved" &&
      body.run === key &&
      !body.manual
    ) {
      reviewed = true;
      return route.fulfill({ json: { ok: true } });
    }
    errors.push("Operação inesperada");
    return route.abort();
  });
  for (const width of [1440, 390]) {
    reviewed = false;
    attempts = 0;
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    await page.goto(site + "/agent");
    await abrirAreaAgentes(page, "", "Laboratório");
    await click("Aprendizado");
    await page.locator("summary").filter({ hasText: question }).first().click();
    await click("Usar correção como ponto de partida");
    await page
      .getByLabel("Justificativa da decisão")
      .fill("Atendimento consultivo");
    const approve = button("Aprovar para o rascunho");
    assert.ok(await approve.isDisabled());
    await click("Testar orientação");
    await page.getByText(/Revise a orientação ·/).waitFor();
    assert.ok(await approve.isDisabled());
    assert.equal(await page.getByText(/Revisei manualmente/).count(), 0);
    await click("Repetir comparação");
    const result = page.getByText(/Passou na comparação/);
    await result.waitFor();
    assert.ok(await approve.isEnabled());
    await result.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await fit(main);
    await shot("aprendizado-" + width);
    await approve.click();
    await page.getByText(/Rascunho atualizado/).waitFor();
    assert.ok(reviewed);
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
    "Aprendizado em 1440 e 390 px com respostas simuladas. Regressão bloqueada e aprovação em rascunho sem publicação ou envio.",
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
