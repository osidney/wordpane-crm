// Executar apenas com o seed local de demonstração (funil, empresas, conversas).
// node --env-file=.env.local-test scripts/local/testar-mobile.mjs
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
  page.setDefaultTimeout(6500);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400 && r.url().includes("first-access"))
      errors.push("first-access " + r.status());
  });
  const btn = (name) => page.getByRole("button", { name, exact: true }).first();
  const go = async (path) => {
    await page.goto(site + path, {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });
    await page.waitForTimeout(650);
  };
  let loss,
    second,
    first,
    moves = 0,
    at,
    mode;
  const name =
    "Clínica de Saúde Multidisciplinar Internacional de São Paulo " +
    "NomeSemEspacos".repeat(6);
  await page.route("**/api/pipeline/board", async (r) => {
    const res = await r.fetch(),
      data = await res.json();
    const stages = data.stages.filter(
      (s) =>
        (s.funnelId ?? "principal") === (data.funnels[0]?.id ?? "principal"),
    );
    first = stages[0].id;
    second = stages[1].id;
    loss = stages.find((s) => s.kind === "lost").id;
    const l = data.leads[0];
    l.stageId = at || first;
    l.contact.name = name;
    data.leads = [l];
    await r.fulfill({ json: data });
  });
  await page.route("**/api/pipeline/leads/*", async (r) => {
    if (r.request().method() !== "PATCH") return r.continue();
    moves++;
    if (mode === "reject") return r.fulfill({ status: 403, json: {} });
    at = r.request().postDataJSON().stageId;
    await r.fulfill({ json: { ok: true } });
  });
  await page.route("**/api/conversations/**", (r) =>
    r.request().method() === "GET"
      ? r.continue()
      : r.fulfill({ json: { ok: true } }),
  );
  let fixtureId;
  await page.route("**/api/conversations?*", async (r) => {
    const res = await r.fetch(),
      data = await res.json();
    // Keep the same chat across queue changes, even when the list reorders.
    fixtureId ??= data.conversations.find(c => c.sla && !c.group)?.id;
    for (const c of data.conversations) {
      if (c.id === fixtureId) c.contact.name = name;
      c.windowOpen = true;
    }
    await r.fulfill({ json: data });
  });
  const over = () =>
    page.evaluate(() =>
      Array.from(
        document.querySelectorAll(
          "main,nav,header,.wp-inbox,.crm-mobile-editor,[data-lead-id],.wf-metrics, .wp-workbar,.crm-reply-tools",
        ),
      )
        .filter((n) => n.offsetWidth > 0 && n.scrollWidth - n.clientWidth > 3)
        .map((n) => n.tagName + ":" + (n.scrollWidth - n.clientWidth)),
    );
  // O SVG pode crescer com a largura e empurrar as datas para o cartão seguinte.
  await go("/results");
  const sales = page.getByRole("slider", { name: "Vendas acumuladas por período" });
  await sales.waitFor();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 390, 1440, 1880]) {
    await page.setViewportSize({ width, height: 900 });
    const fits = await sales.evaluate((input) => {
      const card = input.closest("section");
      const graph = input.parentElement;
      const dates = graph.nextElementSibling?.getBoundingClientRect();
      const caption = card.querySelector("p").getBoundingClientRect();
      return dates && graph.getBoundingClientRect().bottom < dates.top &&
        dates.bottom < caption.top && caption.bottom < card.getBoundingClientRect().bottom;
    });
    assert.ok(fits, `Gráfico, datas e legenda devem caber no cartão de vendas em ${width}px`);
  }
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ["/results", "/formularios", "/pipeline", "/inbox"]) {
      mode = "";
      at = null;
      moves = 0;
      await go(path);
      console.log(width, path);
      assert.deepEqual(await over(), []);
      if (process.env.QA_OUTPUT)
        await page.screenshot({
          path:
            process.env.QA_OUTPUT +
            "/crm-" +
            width +
            "-" +
            path.slice(1) +
            ".png",
        });
      const combo = (n) => page.getByRole("combobox", { name: n, exact: true });
      if (path === "/results" && width === 320) {
        const from = await page.getByLabel("De", { exact: true }).boundingBox();
        const to = await page.getByLabel("Até", { exact: true }).boundingBox();
        assert.ok(from.width >= 160 && to.width >= 160 && from.y + from.height <= to.y,
          "As datas precisam mostrar o ano completo em telas estreitas");
      }
      if (path === "/results") {
        const nav = page.getByRole("navigation", { name: "Seções de Resultados" });
        if (width < 768) {
          await nav.getByRole("button", { name: /^Seções de Resultados:/ }).click();
          const sheet = page.getByRole("dialog", { name: "Seções de Resultados" });
          await sheet.waitFor();
          assert.ok((await sheet.getByRole("button").count()) >= 6);
          await sheet.getByRole("button", { name: "Prospecção", exact: true }).click();
          await sheet.waitFor({ state: "hidden" });
          await nav.getByRole("button", { name: "Seções de Resultados: Prospecção" }).waitFor();
        } else {
          await nav.getByRole("button", { name: "Comercial", exact: true }).click();
          await nav.getByRole("button", { name: "Prospecção", exact: true }).click();
        }
        await page.locator("#resultados-prospeccao").waitFor();
        assert.deepEqual(await over(), []);
      }
      if (path === "/formularios") {
        const field = combo("Área de formulários");
        if (width < 768) {
          await field.waitFor();
          assert.ok((await field.locator("option").count()) >= 5);
          await field.selectOption({ index: 1 });
          assert.equal(await field.evaluate((n) => n.selectedIndex), 1);
        } else assert.equal(await field.count(), 0);
      }
      if (path === "/pipeline") {
        const field = combo("Etapa do funil"),
          move = page.locator('select[aria-label^="Mover etapa de"]');
        if (width > 767) {
          assert.ok(
            (await page.locator("[data-kind][data-colored]").count()) > 1,
          );
          assert.equal(await move.count(), 0);
          continue;
        }
        await field.waitFor();
        assert.equal(
          await page.locator("[data-kind][data-colored]").count(),
          1,
        );
        assert.ok(
          /\(1\)/.test(await field.locator("option:checked").innerText()),
        );
        if (process.env.QA_OUTPUT) {
          await move.scrollIntoViewIfNeeded();
          await page.screenshot({
            path: process.env.QA_OUTPUT + "/crm-" + width + "-card.png",
          });
        }
        await field.selectOption(second);
        await page.getByText("Nenhuma negociação", { exact: true }).waitFor();
        await field.selectOption(first);
        await move.selectOption(loss);
        await btn("Cancelar").click();
        assert.equal(moves, 0);
        mode = "reject";
        await move.selectOption(second);
        await page.getByText(/Não foi possível confirmar a mudança/).waitFor();
        mode = "";
        await move.selectOption(second);
        await page.waitForFunction(
          (id) =>
            document.querySelector('[aria-label="Etapa do funil"]').value ===
            id,
          second,
        );
        assert.equal(moves, 2);
        assert.deepEqual(await over(), []);
      }
      if (path === "/inbox") {
        if (width < 768) {
          const strip = page.locator("#mobile-waiting-slot [data-esperando-cintillo]");
          await strip.waitFor();
          assert.equal(await page.locator("[data-esperando-aviso]").count(), 0);
          assert.equal(await page.getByRole("tab").count(), 3);
          await btn("Filtrar").click();
          const filters = page.getByRole("dialog", { name: "Filtros da caixa de entrada" });
          assert.deepEqual(await filters.getByLabel("Fila").locator("option").evaluateAll(
            options => options.map(option => option.value)
          ), ["all", "postponed", "archived", "groups"]);
          await btn("Ver conversas").click();
          const notifications = page.getByRole("button", {name: /^Notificações/});
          assert.equal(await notifications.count(), 1);
          await notifications.click();
          await page.getByRole("dialog", { name: "Notificações" }).waitFor();
          await page.keyboard.press("Escape");
          await strip.getByRole("button", {name: /^Avisos de espera/}).click();
          await page.getByRole("link", {name: "Preferências", exact: true}).waitFor();
          await page.keyboard.press("Escape");
          await strip.locator("[data-esperando-ver]").click();
          await page.locator('[role="tab"][aria-selected="true"] [data-pestana-count="esperando"]').waitFor();
          await page.getByRole("tab", {name: /^Todas/}).click();
        }
        const row = page
          .locator("[data-lista-chats] button")
          .filter({ hasText: "Clínica de Saúde" })
          .first();
        await row.click();
        const input = page.getByRole("textbox", {
          name: "Mensagem",
          exact: true,
        });
        await input.waitFor();
        if (width > 767) {
          assert.ok(await row.isVisible());
          continue;
        }
        assert.ok(!(await row.isVisible()));
        await btn("Mostrar detalhes").click();
        await btn("Ocultar painel").click();
        assert.deepEqual(await over(), []);
        await input.fill("Rascunho local para validar a digitação.");
        await page.evaluate(() => {
          Object.defineProperty(visualViewport, "height", {
            configurable: true,
            value: 390,
          });
          visualViewport.dispatchEvent(new Event("resize"));
        });
        await page.waitForTimeout(250);
        const rect = await input.boundingBox(),
          send = await btn("Enviar").boundingBox();
        if (process.env.QA_OUTPUT)
          await page.screenshot({
            path: process.env.QA_OUTPUT + "/crm-" + width + "-keyboard.png",
          });
        console.log(
          "keyboard",
          rect.y + rect.height,
          send.y + send.height,
          await over(),
        );
        assert.ok(
          rect.y >= 0 &&
            rect.y + rect.height <= 390 &&
            send.y + send.height <= 390,
        );
        await page.evaluate(() => {
          delete visualViewport.height;
          visualViewport.dispatchEvent(new Event("resize"));
        });
        await btn("Voltar para as conversas").click();
        await row.waitFor();
        await row.click();
        await input.waitFor();
        assert.match(await input.inputValue(), /Rascunho local/);
        await input.fill("");
      }
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
