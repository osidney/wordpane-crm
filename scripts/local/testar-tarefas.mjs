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
const before = sql("select row_to_json(w) from crm_task_workspace w");
let rev = JSON.parse(before || "{}").revision || 0;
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
  page.on("response", (r) => {
    if (r.url().includes("/api/tasks") && r.status() >= 400)
      errors.push(r.status() + " " + new URL(r.url()).pathname);
  });
  const select = page.locator('select[aria-label="Visualização"]');
  const btn = (name) => page.getByRole("button", { name, exact: true }).first();
  const check = async (w, name) => {
    await page.waitForTimeout(360);
    const overflow = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          'html,main,[role=dialog],section[aria-label="Lista de tarefas"]',
        ),
      ]
        .filter((n) => n.scrollWidth > n.clientWidth + 2)
        .map((n) => [n.tagName, n.clientWidth, n.scrollWidth]),
    );
    await page.screenshot({ path: out + "/" + name + "-" + w + ".png" });
    console.log(w, name, JSON.stringify(overflow));
    if (overflow.length) errors.push([w, name, overflow]);
  };
  for (const w of [1280, 390, 320]) {
    await page.setViewportSize({ width: w, height: w === 1280 ? 920 : 790 });
    await page.goto(site + "/tarefas", { waitUntil: "domcontentloaded" });
    await btn("Planejar").waitFor();
    await page.waitForTimeout(650);
    for (const [key, label] of Object.entries({
      list: "Lista",
      kanban: "Kanban",
      timeline: "Linha do tempo",
      calendar: "Calendário",
      matrix: "Matriz",
    })) {
      if ((await select.inputValue()) !== key) {
        const put = page.waitForResponse(
          (r) =>
            r.url().endsWith("/api/tasks/workspace") &&
            r.request().method() === "PUT",
        );
        if (await select.isVisible()) await select.selectOption(key);
        else await btn(label).click();
        const r = await put;
        assert.equal(r.status(), 200);
        rev = (await r.json()).revision;
      }
      if (key === "kanban") {
        await page.reload({ waitUntil: "domcontentloaded" });
        await btn("Planejar").waitFor();
        await page.waitForTimeout(550);
        assert.equal(await select.inputValue(), key);
      }
      await check(w, key);
    }
    if (w < 768) {
      await btn("Buscar e filtrar · Minhas tarefas").click();
      await btn("Equipe").click();
      await page.getByLabel("Buscar na lista").fill("Teste");
      await btn("Ocultar busca e filtros 1").click();
      await btn("Buscar e filtrar · Equipe 1").click();
      await btn("Minhas").click();
      await btn("Ocultar busca e filtros").click();
    }
    await btn("Planejar").click();
    await page
      .getByPlaceholder(/Ligar para o Rafael/)
      .fill(
        "Ligar para o Rafael amanhã às 14h, prioridade alta, lembrar 30 minutos antes",
      );
    await btn("Preparar tarefa").click();
    await page
      .getByRole("dialog")
      .getByText("Criar tarefa", { exact: true })
      .waitFor();
    await check(w, "planejar");
    await page.keyboard.press("Escape");
    for (const [label, file] of [
      ["Produtividade", "produtividade"],
      ["Organizar", "organizar"],
      ["Modelos e automações", "modelos"],
      ["Nova tarefa", "nova"],
    ]) {
      await btn(label).click();
      await page.getByRole("dialog").waitFor();
      await check(w, file);
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "hidden" });
    }
  }
  const stale = await ctx.request.put(site + "/api/tasks/workspace", {
    headers: { origin: site },
    data: {
      revision: rev - 1,
      settings: { boards: {}, folders: {}, saved: [] },
    },
  });
  assert.equal(stale.status(), 409);
  const testId = crypto.randomUUID();
  try {
    await btn("Planejar").click();
    await page
      .getByPlaceholder(/Ligar para o Rafael/)
      .fill(
        "Revisão local " +
          testId +
          " amanhã às 14h, prioridade alta, lembrar 30 minutos antes",
      );
    await btn("Preparar tarefa").click();
    const response = page.waitForResponse(
      (r) => r.url().endsWith("/api/tasks") && r.request().method() === "POST",
    );
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Criar tarefa", exact: true })
      .click();
    const created = await response;
    assert.equal(created.status(), 201);
    const task = (await created.json()).task;
    assert.equal(task.priority, 3);
    assert.equal(task.reminderMinutes, 30);
    assert.equal(task.title, "Revisão local " + testId);
    console.log("Criação rápida e proteção de revisão OK");
  } finally {
    sql("delete from crm_task where title='Revisão local " + testId + "'");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  if (rev)
    sql(
      before
        ? `update crm_task_workspace set settings=(r.x).settings,revision=(r.x).revision,updated_at=(r.x).updated_at from (select json_populate_record(null::crm_task_workspace,'${before.replaceAll("'", "''")}'::json) x) r where member_id=(r.x).member_id and revision=${Number(rev)}`
        : `delete from crm_task_workspace where revision=${Number(rev)} and member_id=(select id from member)`,
    );
}
