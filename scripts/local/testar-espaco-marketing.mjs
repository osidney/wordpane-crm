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
  const id = "qaads" + Date.now();
  assert.equal(sql("select count(*) from organization"), "1");
  assert.equal(
    sql("select count(*) from settings_module where module='marketing'"),
    "1",
  );
  assert.equal(sql("select count(*) from marketing_account"), "0");
  const priority = page.locator("#atencao");
  const all = page.getByRole("button", {
    name: "Ver todos · Prioridades",
    exact: true,
  });
  const count = async () =>
    Number(await priority.locator("header span").first().innerText());
  const review = 'a[href^="/marketing?"]';
  const today = async (query = "") => {
    await go("/meu-dia" + query);
    await priority.waitFor();
    assert.equal(await page.getByText(/Marketing de ontem/).count(), 0);
    assert.equal(
      await page.getByText(/Confira utm_source|Dias do CRM em/).count(),
      0,
    );
  };
  const openAlert = async (action) => {
    assert((await count()) > 0);
    const main = priority.locator(review);
    const inView = await main.count();
    assert(inView <= 1);
    await all.click();
    const dialog = page.getByRole("dialog", { name: "Prioridades" });
    await dialog.waitFor();
    assert.equal(await dialog.locator("li").count(), await count());
    const item = dialog.locator(review);
    assert.equal(await item.count(), 1);
    assert((await item.innerText()).includes(action));
    if (!inView) return item;
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    return main;
  };
  const update = (changes) =>
    sql(
      "update marketing_account set " +
        changes +
        " where provider='meta' and account_id='" +
        id +
        "'",
    );
  try {
    sql(`insert into marketing_account(organization_id,provider,account_id,name,currency,timezone,enabled,synced_at,source)
      select id,'meta','${id}','Conta de demonstração','BRL','UTC',true,now(),'zernio' from organization`);
    await today();
    const before = await count();
    assert.equal(await priority.locator(review).count(), 0);
    await go("/marketing");
    await page
      .getByText("Sem dados de anúncios para esta seleção")
      .first()
      .waitFor();
    const error = "Falha ao sincronizar anúncios";
    update("sync_error='Falha interna de teste'");
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({
        width,
        height: width === 1440 ? 1000 : 844,
      });
      await today();
      assert.equal(await count(), before + 1);
      const row = await openAlert("Revisar conexão");
      assert.match(await row.innerText(), /Marketing · Meta Ads/);
      assert((await row.innerText()).includes(error));
      assert.equal(
        await row.getAttribute("href"),
        "/marketing?section=accounts",
      );
      await row.scrollIntoViewIfNeeded();
      assert(await row.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
      const container = page.getByRole("dialog", { name: "Prioridades" });
      if (dir) {
        const card = (await container.isVisible()) ? container : priority;
        await card.screenshot({ path: dir + "/prioridades-" + width + ".png" });
        await row.screenshot({ path: dir + "/linha-" + width + ".png" });
      }
      await shots("meu-dia-" + width);
      if (width === 1440) {
        await row.click();
        await page
          .getByRole("heading", { name: "Contas de anúncios", exact: true })
          .first()
          .waitFor();
      }
    }
    for (const days of [7, 30]) {
      await today("?dias=" + days);
      assert.equal(await page.getByText(error, { exact: true }).count(), 0);
      if (await all.isVisible()) {
        await all.click();
        assert.equal(
          await page
            .getByRole("dialog", { name: "Prioridades" })
            .locator(review)
            .count(),
          0,
        );
      }
    }
    await page.setViewportSize({ width: 1440, height: 1000 });
    update("sync_error=null,synced_at=now()-interval '25 hours'");
    await today();
    assert((await (await openAlert("Ver contas")).innerText()).includes("24h"));
    update("synced_at=now()");
    await today();
    assert.equal(await count(), before);
    sql(`insert into marketing_paid_guard(organization_id,owner_id,provider,account_id,manager_id,campaign_id,campaign_name,currency,timezone,threshold_cents,state,detail)
       select organization_id,user_id,'meta','${id}','${id}','${id}','Campanha de demonstração','BRL','UTC',1000,'review','Revisão de demonstração'
       from member where role='owner'`);
    await today();
    const campaign = await openAlert("Ver campanha");
    assert.equal(
      await campaign.getAttribute("href"),
      "/marketing?section=especialista&provider=meta&account=" + id,
    );
    await campaign.click();
    await page.getByText("Requer revisão", { exact: true }).first().waitFor();
    update("enabled=false");
    await today();
    assert.equal(await count(), before);
    assert.deepEqual(errors, []);
    console.log(
      "Meu Dia OK. Sem dados, falha, atraso, campanha, atalhos, períodos, lista completa e três larguras.",
    );
  } finally {
    sql(`begin;
      delete from marketing_paid_guard where provider='meta' and account_id='${id}' and campaign_id='${id}';
      delete from marketing_account where provider='meta' and source='zernio' and account_id='${id}' and name='Conta de demonstração';
    commit;`);
  }
} finally {
  await browser.close();
}
