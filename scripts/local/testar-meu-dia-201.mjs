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
  for (const width of [1440,390,320]) {
    await page.setViewportSize({width,height:width===1440?1050:844});
    await go("/meu-dia");
    const main=page.locator("main").last();
    await main.getByText("Direção do dia",{exact:true}).waitFor();
    await shots("meu-dia-final-"+width);
    await main.getByText("Novo item",{exact:true}).click();
    const dialog=page.getByRole("dialog",{name:"Novo item"});
    await dialog.getByText("Nova tarefa").waitFor();
    assert.match(await dialog.getByText("Abrir agenda").getAttribute("href"),/^\/agenda/);
    await page.keyboard.press("Escape");
    await main.getByText("Perguntar ao CRM",{exact:true}).click();
    await page.getByRole("dialog",{name:"Perguntar ao CRM"}).waitFor();
    await page.keyboard.press("Escape");
    await main.getByText("Próximos 7 dias",{exact:true}).click();
    await main.getByText("Direção do período").waitFor();
    await main.getByText("Da equipe",{exact:true}).click();
    await main.getByRole("heading",{name:"Agenda da equipe"}).waitFor();
    await shots("equipe-final-"+width);
    await main.getByText("Próximos 30 dias",{exact:true}).click();
    await page.waitForURL(/30/);
    await main.getByText("Hoje",{exact:true}).first().click();
    await main.getByText("Direção do dia",{exact:true}).waitFor();
    await main.getByText("Revisar plano",{exact:true}).click();
    await page.waitForURL(/inteligencia/);
    console.log("Meu Dia",width,"ok");
  }
  assert.deepEqual(errors,[]);
} catch(e) {
  await page?.screenshot({path:process.env.INTEL_DIR+"/erro-dia.png"});
  throw e;
} finally {await browser.close()}
