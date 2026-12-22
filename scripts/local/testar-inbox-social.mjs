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
const out = process.env.MARKETING_DIR || "/tmp/marketing";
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
  page.setDefaultTimeout(14000);
  const go = async (path) => {
    await page.goto(site + path, {
      waitUntil: "domcontentloaded",
      timeout: 35000,
    });
    await page.waitForTimeout(850);
  };
  const button = (name) => page.getByRole("button", { name, exact: true });
  const shot = async (key) => {
    await page.waitForTimeout(450);
    if (await button("Fechar aviso").first().isVisible())
      await button("Fechar aviso").first().click();
    await page.screenshot({ path: out + "/" + key + ".png" });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      key,
    );
  };
  const list = page.locator("[data-lista-chats]");
  const filter = page.getByRole("button", { name: /^Filtrar/ }).first();
  const option = page
    .locator("select")
    .filter({ has: page.locator('option[value="comments"]') });
  const mariana = list
    .locator("button")
    .filter({ hasText: /Mariana Costa.*Comentário/s })
    .first();
  const target = `simulation and id=encode(sha256(convert_to('["comments","instagram","mariana","demo"]','UTF8')),'hex')`;
  const state =
    "select seen,archived,jsonb_array_length(history) from inbox_social_state where " +
    target;
  const before = sql(state);
  assert(
    ["", "t|f|0"].includes(before),
    "Use uma conversa de demonstração vazia",
  );
  const suffix = " · " + Date.now();
  try {
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: width === 1440 ? 940 : 844 });
      await go("/inbox");
      await mariana.waitFor();
      assert.equal(
        await page
          .getByRole("tablist", { name: "Conversas exibidas" })
          .getByRole("tab")
          .count(),
        3,
      );
      await shot("lista-" + width);
      for (const name of [
        "Instagram",
        "TikTok",
        "Facebook",
        "Google",
        "LinkedIn",
        "YouTube",
        "Threads",
      ]) {
        assert(
          (await list
            .locator('[role=img][aria-label="' + name + '"]')
            .count()) > 0,
          name,
        );
      }
      const channel = page.locator('select[aria-label="Canais"]');
      await channel.selectOption("linkedin");
      assert.equal(await list.locator("li").count(), 1);
      assert((await list.innerText()).includes("André Santos"));
      await channel.selectOption("all");
      const query = page.getByPlaceholder(/^Buscar conversas/).first();
      await query.fill("cinco pessoas");
      await mariana.waitFor();
      assert.equal(await list.locator("li").count(), 1);
      await query.fill("");
      await mariana.waitFor();
      await filter.click();
      await option.selectOption("comments");
      await shot("filtros-" + width);
      await button("Ver conversas").click();
      await mariana.click();
      await button("Público").waitFor();
      await shot("comentario-" + width);
      await page
        .getByRole("textbox", { name: "Público" })
        .fill("Rascunho público");
      await button("Privado").click();
      assert.equal(
        await page.getByRole("textbox", { name: "Privado" }).inputValue(),
        "",
      );
      await button("Público").click();
      assert.equal(
        await page.getByRole("textbox", { name: "Público" }).inputValue(),
        "Rascunho público",
      );
      if (width !== 1440) {
        await button("Detalhes da conversa").first().click();
        await shot("detalhes-" + width);
        await button("Fechar detalhes").first().click();
        await button("Voltar à caixa de entrada").first().click();
        await mariana.waitFor();
      }
      console.log("Largura conferida", width);
    }
    await page.setViewportSize({ width: 1440, height: 940 });
    await mariana.click();
    await button("Privado").click();
    await page
      .getByRole("textbox", { name: "Privado" })
      .fill("Simulação privada" + suffix);
    await button("Simular").click();
    await button("Confirmar simulação").click();
    await page
      .getByText("Simulação privada" + suffix, { exact: true })
      .waitFor();
    await button("Nota interna").first().click();
    await page
      .getByRole("textbox", { name: "Nota interna" })
      .fill("Nota de teste isolada" + suffix);
    await button("Salvar nota").click();
    await page
      .getByText("Nota de teste isolada" + suffix, { exact: true })
      .waitFor();
    await button("Público").click();
    await page
      .getByRole("textbox", { name: "Público" })
      .fill("Resposta pública simulada" + suffix);
    await button("Simular").click();
    await button("Confirmar simulação").click();
    await page
      .getByText("Resposta pública simulada" + suffix, { exact: true })
      .waitFor();
    await page.reload();
    await mariana.click();
    await page
      .getByText("Nota de teste isolada" + suffix, { exact: true })
      .waitFor();
    await page
      .getByText("Resposta pública simulada" + suffix, { exact: true })
      .waitFor();
    assert.equal(await button("Público").count(), 0);
    await button("Concluir").first().click();
    await mariana.waitFor({ state: "hidden" });
    await filter.click();
    await page
      .locator("select")
      .filter({ has: page.locator('option[value="archived"]') })
      .first()
      .selectOption("archived");
    await button("Ver conversas").click();
    await mariana.click();
    await button("Reabrir").first().click();
    await mariana.waitFor({ state: "hidden" });
    assert.deepEqual(errors, []);
    console.log("Nota, simulação, persistência, conclusão e reabertura OK");
  } catch (e) {
    await shot("falha");
    console.log((await page.locator("body").innerText()).slice(-520));
    throw e;
  } finally {
    await page.close();
    const cleanup = before
      ? "update inbox_social_state set history='[]', archived=false"
      : "delete from inbox_social_state";
    sql(
      cleanup +
        " where " +
        target +
        " and not exists(select 1 from jsonb_array_elements(history) h where h->>'body' not like '%" +
        suffix +
        "')",
    );
    assert.equal(sql(state), before);
  }
} finally {
  await browser.close();
}
