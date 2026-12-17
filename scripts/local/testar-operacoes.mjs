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
    await route.fulfill({
      response,
      json: {
        ...initial,
        options: {
          ...initial.options,
          businessModules: [
            "clinic",
            "legal",
            "barber",
            "food",
            "agency",
            "aesthetics",
            "projects",
            "petshop",
            "agro",
          ],
        },
        config,
      },
    });
  });

  await page.route("**/api/agent/recovery", (route) =>
    route.fulfill({
      json: {
        enabled: true,
        rules: [],
        stages: [
          { id: "q", name: "Qualificação", funnelId: "p", funnel: "Principal" },
          { id: "b", name: "Proposta", funnelId: "p", funnel: "Principal" },
        ],
        results: [
          {
            stage: "q",
            started: 23,
            open: 5,
            attention: 2,
            stopped: 1,
            sent: 15,
            replied: 9,
            won: 3,
          },
        ],
      },
    }),
  );
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    await page.goto(site + "/agent");
    await button("Editar").first().click();
    const dialog = page.getByRole("dialog");
    await click("Permissões", dialog);
    const summary = dialog
      .locator("summary")
      .filter({ hasText: "Consultar módulos do negócio" });
    await summary.click();
    const checks = summary.locator("..").getByRole("checkbox");
    assert.equal(await checks.count(), 9);
    for (let i = 0; i < 18; i++) await checks.nth(i).check();
    assert.equal(await checks.count(), 18);
    await checks.nth(0).uncheck();
    assert.equal(await checks.count(), 17);
    await checks.nth(0).check();
    assert.equal(await checks.nth(1).isChecked(), false);
    await checks.nth(1).check();
    await summary.evaluate((el) => el.scrollIntoView({ block: "start" }));
    await fit(dialog);
    await shot("modulos-" + width);
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await click("Comercial");
    await click("Recuperação");
    const results = page.getByText("Com ganho", { exact: true });
    await results.waitFor();
    await results.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await fit(main);
    await shot("recuperacao-" + width);
    await page
      .getByRole("combobox", { name: "Funil de vendas e etapa" })
      .selectOption("b");
    await page.getByText(/Nenhum retorno iniciado nesta etapa/).waitFor();
  }
  assert.deepEqual(errors, []);
  assert.equal(
    sql(
      "select count(*) from agent_team_version where organization_id='" +
        org +
        "'",
    ),
    "0",
  );
  console.log(
    "Permissões de nove módulos, remoção de acesso e troca de etapa verificadas com dados fictícios, sem gravação.",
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
