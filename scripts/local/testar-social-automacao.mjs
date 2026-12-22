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
  const tag = "qa-social-automation-" + Date.now();
  const btn = (name, root = page) =>
    root.getByRole("button", { name, exact: true }).first();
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
    await page.route("https://**/*", (route) => route.abort());
    await page
      .getByRole("button", { name: /@exemplo/i })
      .first()
      .click();
    await page.locator("#wp-social-caption").fill(tag);
    await page
      .getByLabel("URL pública da mídia")
      .fill("https://example.org/arte.png");
    await page.getByLabel("Automatizar comentários no Instagram").check();
    const reuse = page.getByLabel("Automação da publicação");
    await reuse.selectOption({ index: 1 });
    assert.equal(await page.locator('input[name="name"]').count(), 0);
    await reuse.selectOption({ index: 0 });
    await page
      .getByLabel("Link para o botão (opcional)")
      .fill("https://example.org/oferta");
    await btn("Gerar automação com IA").click();
    await btn("Aplicar sugestão").waitFor();
    assert.equal(
      await page.locator('input[name="name"]').first().inputValue(),
      tag,
    );
    await btn("Aplicar sugestão").click();
    assert.equal(
      await page.getByLabel("URL segura").inputValue(),
      "https://example.org/oferta",
    );
    await page.getByLabel("Link para o botão (opcional)").fill("");
    await btn("Gerar automação com IA").click();
    await btn("Aplicar sugestão").click();
    await page
      .getByLabel("Continuar quando a pessoa responder no Direct")
      .check();
    await page.getByLabel("Adicionar gatilho de emoji").first().click();
    await page.keyboard.press("Escape");
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await page
        .getByLabel("Automatizar comentários no Instagram")
        .scrollIntoViewIfNeeded();
      await shots("instagram-integrado-" + width);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page
      .getByLabel("Link para o botão (opcional)")
      .fill("https://example.org/oferta");
    await btn("Gerar automação com IA").click();
    await btn("Aplicar sugestão").click();
    assert.equal(
      await page
        .getByLabel("Continuar quando a pessoa responder no Direct")
        .isChecked(),
      false,
    );
    await btn("Converter em sequência").click();
    const add = page.getByLabel("Adicionar ação", { exact: false });
    await add.selectOption("wait");
    await add.selectOption("file");
    const upload = page.waitForResponse(
      (r) =>
        r.url().includes("/api/instagram/automation-files") &&
        r.request().method() === "POST",
      { timeout: 10000 },
    );
    await page
      .locator('fieldset input[accept*=".pdf"]')
      .setInputFiles({
        name: tag + ".pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.7\n% fixture local\n%%EOF"),
      });
    const response = await upload;
    assert.equal(response.status(), 200);
    const file = await response.json();
    await page.getByLabel("Enviar por link de download").check();
    assert.equal(
      await page.getByLabel("Arquivo da automação").inputValue(),
      file.id,
    );
    await add.selectOption("human");
    for (const width of [320, 390, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.getByLabel("Arquivo da automação").scrollIntoViewIfNeeded();
      await shots("instagram-arquivo-" + width);
    }
    await page.getByLabel(/Agendar para/).fill(localDate(schedule));
    await btn("Salvar rascunho e revisar").click();
    await dialog.waitFor();
    assert.equal(
      sql(
        "select document->'instagramAutomation'->'rule'->'steps'->0->'buttons'->0->>'url' from marketing_social_post where simulation and document->>'caption'='" +
          tag +
          "'",
      ),
      "https://example.org/oferta",
    );
    assert.equal(
      sql(
        "select document->'instagramAutomation'->'rule'->'steps'->2->>'fileId' from marketing_social_post where simulation and document->>'caption'='" +
          tag +
          "'",
      ),
      file.id,
    );
    await btn("Simular aprovação", dialog).click();
    await page
      .getByText(/Simulação concluída. Nenhuma publicação/)
      .first()
      .waitFor();
    console.log(
      "OK: criação, prévia, aplicação, agendamento simulado, 1440/390/320",
    );
    assert.deepEqual(errors, []);
  } finally {
    const path = sql(
      "delete from media_asset where payload->>'source'='instagram-library' and file_name='" +
        tag +
        ".pdf' returning storage_path",
    );
    if (path && /^[a-z0-9_-]+\/[0-9a-f-]{36}$/i.test(path)) {
      docker(
        "wordpane-crm-local-app-1",
        "node",
        "-e",
        "require('node:fs').unlinkSync(require('node:path').join(process.env.MEDIA_DIR,process.argv[1]))",
        path,
      );
    }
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
