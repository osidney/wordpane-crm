// Executar apenas com o seed local de demonstração (funil, empresas, conversas).
// node --env-file=.env.local-test scripts/local/testar-mobile-dia.mjs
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
  const combo = (name) => page.getByRole("combobox", { name, exact: true });
  const keyboard = async (height) => {
    await page.evaluate((h) => {
      if (h)
        Object.defineProperty(visualViewport, "height", {
          configurable: true,
          value: h,
        });
      else delete visualViewport.height;
      visualViewport.dispatchEvent(new Event("resize"));
    }, height);
    await page.waitForTimeout(230);
  };
  const fit = async (field, h) => {
    const rect = await field.boundingBox();
    assert.ok(
      rect && rect.y >= 0 && rect.y + rect.height <= h + 1,
      JSON.stringify(rect),
    );
  };
  const long =
    "Cliente de teste com nome extenso " + "NomeSemEspacos".repeat(6);
  for (const width of [320, 390, 1280]) {
    const mobile = width < 768;
    await page.setViewportSize({ width, height: width === 320 ? 640 : 800 });
    async function check(s) {
      await page.waitForTimeout(160);
      if (process.env.QA_OUTPUT)
        await page.screenshot({
          path: process.env.QA_OUTPUT + "/after-" + width + "-" + s + ".png",
        });
      const over = await page.evaluate(() =>
        [
          ...document.querySelectorAll(
            "main,header,nav,dialog[open],dialog[open] footer",
          ),
        ]
          .filter((n) => n.clientWidth > 0 && n.scrollWidth - n.clientWidth > 3)
          .map((n) => n.tagName + ":" + (n.scrollWidth - n.clientWidth)),
      );
      console.log(width, s, over);
      assert.deepEqual(over, []);
    }
    await go("/meu-dia");
    await check("meu-dia");
    await page
      .getByRole("link", { name: "Abrir agenda", exact: true })
      .first()
      .click();
    await page.waitForURL(/\/agenda/);
    await check("agenda");
    if (mobile) {
      await combo("Tipo de compromisso").selectOption("task");
      await page.waitForURL(/tipo=task/);
    } else
      await page
        .getByRole("navigation", { name: "Filtrar agenda" })
        .getByRole("link", { name: "Tarefas", exact: true })
        .click();
    await page.waitForURL(/tipo=task/);
    for (const [name, id] of [
      ["Semana", "semana"],
      ["Mês", "mes"],
      ["Ano", "ano"],
      ["Dia", "dia"],
    ]) {
      await page
        .getByRole("navigation", { name: "Visualização da agenda" })
        .getByRole("link", { name, exact: true })
        .click();
      await page.waitForURL("**/agenda?vista=" + id + "&**");
      assert.match(page.url(), /tipo=task/);
      await check("agenda-" + id);
    }
    await go("/tarefas");
    await check("tarefas");
    if (mobile) {
      await combo("Planejamento de tarefas").selectOption("late");
      await btn("Buscar e filtrar · Minhas tarefas").click();
      await page.getByLabel("Buscar na lista").fill("Teste");
      await btn("Ocultar busca e filtros 1").click();
    }
    await btn("Nova tarefa").click();
    const field = page.locator("dialog[open] input:visible").first();
    await field.fill(long);
    if (mobile) await keyboard(336);
    await check("tarefasKeyboard");
    if (mobile) {
      await fit(field, 336);
      await fit(btn("Criar tarefa"), 336);
      await keyboard(0);
    }
    await btn("Fechar tarefa").click();
    await go("/contacts");
    await check("contacts");
    if (mobile) {
      await btn("Filtros de contatos").click();
      await combo("Filtrar por etapa do funil").waitFor();
      await btn("Filtros de contatos").click();
    }
    await page
      .getByRole("button", { name: /Abrir ficha de/ })
      .first()
      .click();
    await check("ficha");
    if (mobile) {
      const sections = combo("Seção da ficha");
      for (const val of [
        "address",
        "networks",
        "attendance",
        "crm",
        "identity",
      ])
        await sections.selectOption(val);
    }
    await btn("Fechar ficha").click();
    await btn("Novo contato").click();
    await field.fill(long);
    if (mobile) {
      await combo("Seção da ficha").selectOption("address");
      await combo("Seção da ficha").selectOption("identity");
      assert.equal(await field.inputValue(), long);
      await field.focus();
      await keyboard(336);
    }
    await check("contactsKeyboard");
    if (mobile) {
      await fit(field, 336);
      await fit(btn("Criar contato"), 336);
      await keyboard(0);
    }
    await btn("Fechar ficha").click();
    await go("/prospeccao");
    const area = combo("Área de prospecção");
    if (await area.isVisible()) await area.selectOption("companies");
    else await btn("Empresas").click();
    await page.getByText("Empresas encontradas", {exact:true}).first().waitFor();
    await check("prospeccao");
    await go("/propostas");
    await page
      .getByRole("link", { name: "Nova proposta", exact: true })
      .first()
      .click();
    await page.getByRole("heading", { name: "Nova proposta" }).waitFor();
    await check("propostas");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
