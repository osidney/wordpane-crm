// Apenas para o seed local com um único integrante.
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
const docker = (...args) =>
  execFileSync("docker", ["exec", ...args], { encoding: "utf8" }).trim();
const sql = (q) =>
  docker(
    "wordpane-crm-local-postgres-1",
    "psql",
    "-U",
    "postgres",
    "wordpane",
    "-Atc",
    q,
  );
if (
  docker("wordpane-crm-local-app-1", "printenv", "WORDPANE_LOCAL_SIMULATOR") !==
    "1" ||
  sql("select count(*) from member") !== "1"
)
  throw Error("Use apenas a demonstração local");
const out = process.env.TASK_SCREEN_DIR || "/tmp/task-shots";
mkdirSync(out, { recursive: true });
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
  const page = await ctx.newPage();

  page.setDefaultTimeout(5500);
  page.on("pageerror", (e) => errors.push(e.message));
  const id = sql(
    "select id from crm_task where title like 'Conferir estoque%' limit 1",
  );
  assert(id);
  const baseline = process.env.BASELINE === "1";
  const check = async (label) => {
    const offsets = await page
      .getByRole("checkbox", { name: label, exact: true })
      .evaluate((input) => {
        const parent = input.closest("label"),
          range = document.createRange();
        range.selectNodeContents(parent.lastChild);
        const r = range.getBoundingClientRect(),
          box = input.getBoundingClientRect();
        return [
          Math.abs(box.y + box.height / 2 - r.y - r.height / 2),
          r.left - box.right,
        ];
      });
    console.log(label, offsets);
    if (!baseline) {
      assert(offsets[0] < 3 && offsets[1] > 1 && offsets[1] < 20);
      const control = page.getByRole("checkbox", { name: label, exact: true });
      const value = await control.isChecked();
      await page.getByText(label, { exact: true }).first().click();
      assert.equal(await control.isChecked(), !value);
    }
  };
  for (const width of [1440, 1280, 390, 320]) {
    await page.setViewportSize({ width, height: 1270 });
    await page.goto(site + "/tarefas/" + id, {
      waitUntil: "domcontentloaded",
      timeout: 25000,
    });
    await page
      .getByRole("button", { name: "Editar tarefa", exact: true })
      .first()
      .click();
    const summary = page.getByText("Planejamento e etiquetas", { exact: true });
    await summary.click();
    await page.getByLabel("Cor da etiqueta").waitFor();
    await page.waitForTimeout(250);
    const screenshot = async (name) =>
      page.screenshot({
        path: out + "/" + name + "-" + width + ".png",
        animations: "disabled",
      });
    console.log(width);
    await screenshot(baseline ? "antes" : "edicao");
    await check("Favorita");
    await check("Fixar");
    if (baseline) continue;
    const tag = page.getByLabel("Nova etiqueta", { exact: true });
    await tag.fill("Urgente");
    await page
      .getByRole("button", { name: "Adicionar", exact: true })
      .first()
      .click();
    const remove = page.getByRole("button", {
      name: "Remover etiqueta Urgente",
    });
    await remove.waitFor();
    await summary
      .locator("..")
      .screenshot({
        path: out + "/planejamento-" + width + ".png",
        animations: "disabled",
      });
    await screenshot("selecionadas");
    await remove.click();
    await page.getByText("Recorrência", { exact: true }).click();
    await page.getByLabel("Frequência").selectOption("weekdays");
    await check("Seg");
    assert.deepEqual(
      await page.evaluate(() =>
        [...document.querySelectorAll("main,details[open],form")]
          .filter((el) => el.scrollWidth > el.clientWidth + 2)
          .map((el) => [el.tagName, el.clientWidth, el.scrollWidth]),
      ),
      [],
    );
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
