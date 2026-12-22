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
  const screenshot = async (name) => {
    if (process.env.MENU_DIR)
      await page.screenshot({
        path: process.env.MENU_DIR + "/" + name + ".png",
      });
  };
  const btn = (parent, name) =>
    parent.getByRole("button", { name, exact: true });
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: width === 1280 ? 900 : 800 });
    for (const [path, label, group, section, count] of [
      ["marketing", "Seções de Marketing", "Relacionamento", "Comentários", 15],
      ["results", "Seções de Resultados", "Comercial", "Prospecção", 0],
      ["agent", "Área dos agentes", "Equipes", "Minhas equipes", 17],
    ]) {
      await go("/" + path);
      const nav = page.getByRole("navigation", { name: label });
      await nav.waitFor();
      const compact = nav.locator('button[aria-haspopup="dialog"]');
      const mobile = await compact.isVisible();
      assert.equal(mobile, width < 1000, path + " " + width);
      const height = await nav.evaluate((el) => el.offsetHeight);
      assert(height <= 52, path + " altura " + height);
      if (width === 1280) await screenshot(path + "-barra");
      const trigger = mobile ? compact : btn(nav, group);
      await trigger.click();
      const panel = mobile
        ? nav.getByRole("dialog")
        : nav.getByRole("group", { name: group });
      await panel.waitFor();
      if (mobile && count)
        assert.equal((await panel.getByRole("button").count()) - 1, count);
      await page.mouse.move(1, 1);
      await screenshot(path + "-" + width);
      assert(
        await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      );
      await page.keyboard.press("Escape");
      await panel.waitFor({ state: "hidden" });
      assert(await trigger.evaluate((el) => el === document.activeElement));
      await trigger.click();
      await btn(panel, section).click();
      await panel.waitFor({ state: "hidden" });
      if (mobile) assert((await trigger.innerText()).includes(section));
      else assert.equal(await trigger.getAttribute("aria-current"), "true");
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      console.log(path, width, height, "ok");
      if (width === 1280 && path === "marketing") {
        for (const [category, options] of [
          ["Anúncios", ["Campanhas", "Criativos"]],
          ["Site e SEO", ["Tráfego do site", "SEO"]],
          [
            "Relacionamento",
            [
              "Redes sociais",
              "Comentários",
              "Menções",
              "Reputação",
              "Ligações",
            ],
          ],
          [
            "Resultados",
            ["Retorno", "Qualidade dos leads", "Conversões", "Análises com IA"],
          ],
        ]) {
          for (const option of options) {
            await btn(nav, category).click();
            await btn(nav, option).click();
            await nav.locator("button[aria-expanded=true]").waitFor({state:"hidden"});
            assert.equal(
              await btn(nav, category).getAttribute("aria-current"),
              "true",
            );
          }
        }
        for (const option of ["Contas conectadas", "Visão geral"]) {
          await btn(nav, option).click();
            await nav.locator("button[aria-expanded=true]").waitFor({state:"hidden"});
          assert.equal(
            await btn(nav, option).getAttribute("aria-current"),
            "page",
          );
        }
        console.log("Marketing 15/15");
      }
    }
    await go("/inbox");
    const filter = page.getByRole("button", { name: /^Filtrar( ·|$)/ }).first();
    await filter.click();
    const dialog = page.getByRole("dialog", {
      name: "Filtros da caixa de entrada",
    });
    await dialog.waitFor();
    assert.doesNotMatch(
      await dialog.innerText(),
      /Comentários do Instagram|Redes, avaliações e ligações/,
    );
    await screenshot("filtros-" + width);
    await dialog.getByLabel("Responsável").selectOption("mine");
    await btn(dialog, "Limpar").click();
    assert.equal(await dialog.getByLabel("Responsável").inputValue(), "all");
    await btn(dialog, "Ver conversas").click();
    await dialog.waitFor({ state: "hidden" });
    assert(await filter.evaluate((el) => el === document.activeElement));
    console.log("inbox", width, "ok");
  }
  for (const [path, name] of [
    ["/marketing?section=mentions", "Seções de Marketing: Menções"],
    ["/agent#custos", "Área dos agentes: Custos"],
    ["/results?tab=sla", "Seções de Resultados: SLA e Resposta"],
  ]) {
    await go(path);
    await btn(page, name).waitFor();
    console.log("Link direto", path, "ok");
  }
  assert.deepEqual(errors, []);
} catch (error) {
  console.error(errors);
  throw error;
} finally {
  await browser.close();
}
