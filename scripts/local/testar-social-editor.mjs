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
  const nav = page.getByRole("navigation", { name: "Seções de redes sociais" });
  const choose = async (i) => {
    if (await nav.locator("select").isVisible())
      await nav.locator("select").selectOption(String(i));
    else await nav.getByRole("button").nth(i).click();
    await page.waitForTimeout(400);
  };
  const schedule = new Date(Date.now() + 86400000 * 3);
  const localDate = (d) =>
    new Date(d.getTime() - d.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
  const dialog = page.getByRole("dialog");
  page.on("dialog", (d) => void d.accept());
  try {
    await go("/marketing?section=social");
    await page.getByText("Simulador local", { exact: false }).first().waitFor();
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({
        width,
        height: width === 1440 ? 1000 : 844,
      });
      await choose(0);
      await shots("editor-" + width);
      if (width === 1440) {
        await page
          .getByRole("button", { name: /Empresa Exemplo/ })
          .first()
          .click();
        await page
          .getByRole("button", { name: /Página Exemplo/ })
          .first()
          .click();
        await page.locator("#wp-social-caption").fill(tag);
        await page.getByText("Personalizar legendas por conta").click();
        await page
          .getByPlaceholder("Usar legenda principal")
          .first()
          .fill(tag + "-custom");
        await page.getByLabel(/Agendar para/).fill(localDate(schedule));
        await btn("Salvar rascunho e revisar").click();
        await dialog.getByText(tag + "-custom", { exact: true }).waitFor();
        await btn("Simular aprovação", dialog).click();
        await page
          .getByText(/Simulação concluída. Nenhuma publicação/)
          .first()
          .waitFor();
      }
      await choose(1);
      await page
        .getByLabel("Mês do calendário")
        .fill(localDate(schedule).slice(0, 7));
      await page.getByLabel("Buscar legenda ou perfil").fill(tag);
      const card = page.locator("article").filter({ hasText: tag }).first();
      await card.waitFor();
      await shots("calendario-" + width);
      if (width === 1440) {
        await btn("Reagendar", card).click();
        schedule.setMinutes(schedule.getMinutes() + 5);
        await dialog
          .locator('input[type="datetime-local"]')
          .fill(localDate(schedule));
        await btn("Confirmar reagendamento", dialog).click();
        await dialog.waitFor({ state: "hidden" });
        await card
          .getByText(new RegExp(localDate(schedule).slice(-5)))
          .first()
          .waitFor();
      }
      for (const i of [2, 3, 4]) {
        await choose(i);
        await shots("social-" + i + "-" + width);
      }
      console.log("Social", width, "ok");
    }
    await choose(2);
    await page.getByLabel("Buscar legenda ou perfil").fill(tag);
    const card = page.locator("article").filter({ hasText: tag }).first();
    await btn("Cancelar agendamento", card).click();
    await card.getByText("Cancelada", { exact: true }).first().waitFor();
    await btn("Duplicar", card).click();
    assert.equal(await page.locator("#wp-social-caption").inputValue(), tag);
    assert.equal(await page.getByLabel(/Agendar para/).inputValue(), "");
    assert.deepEqual(errors, []);
  } finally {
    sql(
      "delete from marketing_social_post where simulation and document->>'caption'='" +
        tag +
        "'",
    );
  }
} catch (e) {
  if (process.env.INTEL_DIR)
    await page?.screenshot({ path: process.env.INTEL_DIR + "/erro.png" });
  throw e;
} finally {
  await browser.close();
}
