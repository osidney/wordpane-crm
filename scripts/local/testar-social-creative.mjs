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
  const tag = "QACreative" + Date.now();
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first();
  try {
    await go("/marketing?section=social");
    await page.getByText("Simulador local", { exact: false }).first().waitFor();
    const key = page.getByLabel("Chave da Zernio");
    if (!(await key.inputValue())) await key.selectOption("local");
    await button("Estúdio Criativo").click();
    await page.getByLabel("O que você quer divulgar?").fill(tag);
    await button("Gerar texto e ideia de arte").click();
    await button("Usar legenda").click();
    assert(
      (await page.locator("#wp-social-caption").inputValue()).includes(tag),
    );
    await page.getByLabel("Título da arte", { exact: true }).fill(tag);
    await button("Usar modelo gráfico").click();
    await button("Usar arte").waitFor();
    const img = page.getByRole("img", { name: tag, exact: true }).first();
    await img.evaluate((el) => el.decode());
    assert.equal(await img.evaluate((el) => el.naturalWidth), 1080);
    const url = await img.getAttribute("src");
    assert(url.startsWith(site + "/api/marketing/social-assets?id="));
    const bytes = await fetch(url, { headers: { Range: "bytes=0-15" } });
    assert.equal(bytes.status, 206);
    assert.equal((await bytes.arrayBuffer()).byteLength, 16);
    await button("Usar arte").click();
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({
        width,
        height: width === 1440 ? 1000 : 844,
      });
      await img.scrollIntoViewIfNeeded();
      await shots("arte-" + width);
      console.log("arte", width, "ok");
    }
    await button("Adicionar ao carrossel").click();
    assert.equal(
      await page.getByLabel("Formato da arte").inputValue(),
      "carousel",
    );
    await button("Minimalista").click();
    assert.equal(
      await button("Minimalista").getAttribute("aria-pressed"),
      "true",
    );
    await button("Usar modelo gráfico").click();
    await page.waitForFunction(
      (old) =>
        Array.from(document.images).some(
          (el) =>
            el.alt.startsWith("QACreative") &&
            el.getAttribute("src") !== old &&
            el.naturalHeight === 1350,
        ),
      url,
    );
    const second = await img.getAttribute("src");
    await button("Adicionar ao carrossel").click();
    await button("Aplicar carrossel").click();
    assert.equal(
      await page.getByLabel("URL pública da mídia").inputValue(),
      url,
    );
    assert.equal(
      await page.getByLabel("Imagem 2", { exact: true }).inputValue(),
      second,
    );
    await shots("carrossel");
    console.log("estilo, formato vertical e carrossel ok");
    await button("Mídias").click();
    await page
      .locator('input[type=file][accept*="video/mp4"]')
      .first()
      .setInputFiles({
        name: tag + ".png",
        mimeType: "image/png",
        buffer: (await import("node:fs")).readFileSync(
          "public/brand/wordpane/icon-192.png",
        ),
      });
    await button(tag + ".png").waitFor();
    await shots("midias");
    await button("Marca e modelos").click();
    await page.getByLabel("Conexão para imagens").waitFor();
    await shots("marca");
    await button("Planejar").click();
    await page.getByLabel("Objetivo da sequência").waitFor();
    await shots("planejar");
    assert.deepEqual(errors, []);
    console.log("upload + marca + planejamento ok");
  } finally {
    const out = sql(
      "delete from marketing_social_asset where name in ('" +
        tag +
        "','" +
        tag +
        ".png') returning organization_id,id",
    );
    for (const line of out.split("\n")) {
      if (!/^[\w-]+\|[a-f0-9-]{36}$/.test(line)) continue;
      const [org, id] = line.split("|");
      docker(
        "wordpane-crm-local-app-1",
        "rm",
        "-f",
        "/data/media/" + org + "/social-" + id,
      );
    }
  }
} catch (e) {
  if (page && process.env.INTEL_DIR)
    await page.screenshot({ path: process.env.INTEL_DIR + "/erro-arte.png" });
  throw e;
} finally {
  await browser.close();
}
