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
  const api = async (path) => {
    const res = await ctx.request.get(site + "/api/intelligence/" + path);
    assert.equal(res.status(), 200, path);
    return res.json();
  };
  for (const path of ["brief", "goals", "customer", "learning"]) {
    assert.equal((await fetch(site + "/api/intelligence/" + path)).status, 401);
    const data = await api(path);
    if (path === "customer") {
      assert(data.rows.length > 0, "Seed sem clientes");
      for (const client of data.rows) {
        const report = await api(
          "customer?contact=" + encodeURIComponent(client.id),
        );
        assert(report);
      }
      console.log("Fichas consultadas", data.rows.length);
    }
    console.log("API", path, "ok");
  }
  for (const question of process.env.INTEL_UI_ONLY
    ? []
    : [
        "Quanto vendemos esta semana?",
        "Agenda amanhã",
        "Quais são as metas?",
        "Quais campanhas deram prejuízo?",
        "Quais clientes podem cancelar?",
        "Resumo do dia",
        "Recebimentos deste mês",
      ]) {
    const r = await ctx.request.post(site + "/api/intelligence/ask", {
      headers: { origin: site },
      data: { question },
    });
    assert.equal(r.status(), 200, question);
    const a = await r.json();
    assert(a.text && a.href.startsWith("/") && Array.isArray(a.lines));
  }
  const button = (name) => page.getByRole("button", { name, exact: true });
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: width === 1440 ? 950 : 844 });
    await go("/inteligencia");
    const nav = page.getByRole("navigation", {
      name: "Seções de Inteligência",
    });
    await nav.waitFor();
    await page.getByText("Direção do dia", { exact: true }).waitFor();
    await shots("resumo-" + width);
    for (const [label, marker, key] of [
      ["Oportunidades", "Negociações para retomar", "radar"],
      ["Clientes", "Buscar cliente", "clientes"],
      ["Metas e gestão", "Metas por agente", "metas"],
      ["Receita e aprendizado", "Receita e rentabilidade", "receita"],
    ]) {
      const compact = nav.locator('button[aria-haspopup="dialog"]');
      if (await compact.isVisible()) await compact.click();
      await nav.getByRole("button", { name: label, exact: true }).click();
      await page.getByText(marker, { exact: true }).first().waitFor();
      await shots(key + "-" + width);
      if (key === "metas") {
        await button("Piloto automático").click();
        await page
          .getByText("Simular diagnóstico", { exact: true })
          .first()
          .waitFor();
        await shots("piloto-" + width);
      }
      if (key === "clientes") {
        const first = page.locator("main button.grid").first();
        await first.click();
        await page.locator("main h3").first().waitFor();
        await shots("memoria-" + width);
      }
    }
    await go("/meu-dia");
    await shots("meu-dia-" + width);
    if (width === 1440) await page.keyboard.press("Alt+i");
    else await button("Perguntar ao CRM").first().click();
    const dialog = page.getByRole("dialog", { name: "Perguntar ao CRM" });
    await dialog
      .getByLabel("Pergunta", { exact: true })
      .fill("Quanto vendemos esta semana?");
    await dialog
      .getByRole("button", { name: "Consultar", exact: true })
      .click();
    await dialog.getByText(/vendas ganhas/).waitFor();
    await shots("pergunta-" + width);
    await page.keyboard.press("Escape");
    console.log("Inteligência", width, "ok");
  }
  assert.deepEqual(errors, []);
} catch (e) {
  if (page && process.env.INTEL_DIR)
    await page.screenshot({ path: process.env.INTEL_DIR + "/falha.png" });
  console.error(errors);
  throw e;
} finally {
  await browser.close();
}
