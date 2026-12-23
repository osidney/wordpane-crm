import { escolherSecao } from "./escolher-rede-social.mjs";
// Apenas para o seed local com um único integrante.
import { execFileSync } from "node:child_process";
const docker = (...args) =>
  execFileSync("docker", ["exec", ...args], { encoding: "utf8" }).trim();
const sql = (q) =>
  docker(
    "wordpane-crm-local-postgres-1",
    "psql",
    "-U",
    "postgres",
    "wordpane",
    "-v",
    "ON_ERROR_STOP=1",
    "-Atc",
    q,
  );
if (
  docker("wordpane-crm-local-app-1", "printenv", "WORDPANE_LOCAL_SIMULATOR") !==
    "1" ||
  sql("select count(*) from member") !== "1"
)
  throw Error("Use apenas a demonstração local");
import assert from "node:assert/strict";
import { chromium } from "playwright";
const errors = [];
const site = "http://127.0.0.1:3220",
  login = await fetch(site + "/api/auth/sign-in/email", {
    method: "POST",
    headers: { origin: site, "content-type": "application/json" },
    body: JSON.stringify({
      email: process.env.LOCAL_ADMIN_EMAIL,
      password: process.env.LOCAL_ADMIN_PASSWORD,
    }),
  });
assert.equal(login.status, 200);
let page;
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const ctx = await browser.newContext({
    serviceWorkers: "block",
    viewport: { width: 1720, height: 1000 },
  });
  await ctx.addCookies(
    login.headers.getSetCookie().map((l) => {
      let [name, ...v] = l.split(";")[0].split("=");
      return { name, value: v.join("="), url: site };
    }),
  );
  await ctx.route("**/*", (r) =>
    new URL(r.request().url()).origin === site ? r.continue() : r.abort(),
  );
  page = await ctx.newPage();

  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(14000);
  const go = async (path) => {
    await page.goto(site + path, {
      waitUntil: "domcontentloaded",
      timeout: 35000,
    });
    await page.waitForTimeout(850);
  };
  const dir = process.env.INTEL_DIR;
  const shots = async (name) => {
    await page.mouse.move(0, 0);
    await page.waitForTimeout(200);
    if (dir) await page.screenshot({ path: dir + "/" + name + ".png" });
    const issues = await page.evaluate(() =>
      [...document.querySelectorAll("main,main section,main nav,dialog[open]")]
        .filter((e) => e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 2)
        .map((e) => [e.tagName, e.scrollWidth, e.clientWidth]),
    );
    assert.deepEqual(issues, [], name);
  };
  const tag = "qa-social-editor-" + Date.now();
  const btn = (name, root = page) =>
    root.getByRole("button", { name, exact: true }).first();
  const choose = async (i) => {
    await escolherSecao(page,["Criar conteúdo","Calendário","Biblioteca","Equipe editorial","Desempenho"][i]);
    await page.waitForTimeout(400);
  };
  const schedule = new Date(Date.now() + 86400000 * 3);
  const localDate = (d) =>
    new Date(d.getTime() - d.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
  page.on("dialog", (d) => d.accept());
  try {
    await go("/marketing?section=social");
    await choose(3);
    await page.getByLabel("Objetivo e orientações").fill(tag);
    await page.getByRole("checkbox", { name: /Empresa Exemplo/ }).check();
    await page.getByLabel(/Primeira publicação/).fill(localDate(schedule));
    await btn("Preparar pauta").click();
    await page.getByRole("dialog").getByRole("button",{name:"Gerar rascunhos",exact:true}).click();
    await page.getByText(/Pauta programada/).waitFor();
    const check = () =>
      sql(
        "select status from marketing_social_job where simulation and brief='" +
          tag +
          "' and mode='supervised'",
      );
    for (let n = 0; n < 42 && check() !== "draft"; n++)
      await page.waitForTimeout(1000);
    assert.equal(check(), "draft");
    await btn("Atualizar fila").click();
    await page.waitForTimeout(500);
    await page.getByLabel("Autonomia").selectOption("auto");
    await btn("Autorizar automação").click();
    await page.getByRole("dialog").getByRole("button",{name:"Autorizar envio",exact:true}).click();
    await page.waitForTimeout(950);
    await btn("Cancelar geração").click();
    await page.waitForTimeout(950);
    assert.equal(
      sql(
        "select status from marketing_social_job where simulation and brief='" +
          tag +
          "' and mode='automatic'",
      ),
      "cancelled",
    );
    assert.equal(
      sql(
        "select count(*) from marketing_social_post p join marketing_social_job j on j.organization_id=p.organization_id and j.post_id=p.id where j.simulation and j.brief='" +
          tag +
          "' and p.state='draft'",
      ),
      "1",
    );
    assert.deepEqual(errors, []);
    console.log(
      "Fila ativa, rascunho criado e autorização futura cancelada no simulador.",
    );
  } finally {
    sql(
      "delete from marketing_social_post where simulation and id in (select post_id from marketing_social_job where simulation and brief='" +
        tag +
        "');delete from marketing_social_job where simulation and brief='" +
        tag +
        "'",
    );
  }
} finally {
  await browser.close();
}
