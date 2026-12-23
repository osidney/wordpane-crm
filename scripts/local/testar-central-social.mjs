// Somente leitura no simulador local. Nenhuma chamada a serviços externos.
import { escolherSecao } from "./escolher-rede-social.mjs";
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { join } from "node:path";

const origin = "http://127.0.0.1:3220";
const output = process.env.VISUAL_DIR;
const problems = [];
assert.equal(
  execFileSync(
    "docker",
    [
      "exec",
      "wordpane-crm-local-app-1",
      "printenv",
      "WORDPANE_LOCAL_SIMULATOR",
    ],
    { encoding: "utf8" },
  ).trim(),
  "1",
);
assert.ok(process.env.LOCAL_ADMIN_EMAIL && process.env.LOCAL_ADMIN_PASSWORD);
if (output) await mkdir(output, { recursive: true });

const browser = await chromium.launch({ channel: "chrome" });
try {
  const ctx = await browser.newContext({
    serviceWorkers: "block",
    reducedMotion: "reduce",
  });
  await ctx.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  const login = await ctx.request.post(origin + "/api/auth/sign-in/email", {
    headers: { origin },
    data: {
      email: process.env.LOCAL_ADMIN_EMAIL,
      password: process.env.LOCAL_ADMIN_PASSWORD,
    },
  });
  assert.equal(login.status(), 200);
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => problems.push(e.message.slice(0, 120)));
  const visit = async (path) => {
    const res = await page.goto(origin + path, {
      waitUntil: "domcontentloaded",
      timeout: 40000,
    });
    assert.ok(res?.ok(), path + " " + res?.status());
    await page.locator("main h1").first().waitFor();
    await page.waitForTimeout(950);
  };
  const positions = new Map();
  const report = async (label) => {
    await page.waitForTimeout(550);
    const width = page.viewportSize().width;
    const layout = await page
      .locator("main nav[aria-label='Seções de redes sociais']")
      .evaluate((nav) => {
        const main = nav.closest("main");
        const heading = main.querySelector("h1");
        const section = main.querySelector("[data-social-section]");
        const menu = nav.getBoundingClientRect();
        const frame = main.getBoundingClientRect();
        return {
          title: heading.textContent,
          section: section.querySelector("h2").textContent,
          description: section.querySelector("p").textContent,
          above: heading.getBoundingClientRect().bottom <= menu.top,
          below: section.getBoundingClientRect().top >= menu.bottom,
          offset: menu.top - frame.top,
        };
      });
    assert.equal(layout.title, "Redes sociais");
    assert.ok(
      layout.above && layout.below && layout.section && layout.description,
      label,
    );
    if (!positions.has(width)) positions.set(width, layout.offset);
    assert.ok(
      Math.abs(layout.offset - positions.get(width)) <= 2,
      JSON.stringify({ label, width, layout }),
    );
    const issues = await page.evaluate(() =>
      [
        document.documentElement,
        ...document.querySelectorAll("main,main section,main nav"),
      ]
        .filter((e) => e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 2)
        .map((e) => [e.tagName, e.clientWidth, e.scrollWidth]),
    );
    if (issues.length) problems.push([label, width, issues]);
    if (output)
      await page.screenshot({
        path: join(output, label + "-" + width + ".png"),
      });
    console.log(width, label);
  };
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 940 });
    await visit("/redes-sociais");
    await page.getByText("Próximas publicações", { exact: true }).waitFor();
    assert.equal(
      (await page.locator('a[href="/redes-sociais"]').count()) > 0 ||
        width < 768,
      true,
    );
    await report("visao-geral");
    for (const [name, id] of [
      ["Criar conteúdo", "criar"],
      ["Calendário", "calendario"],
      ["Biblioteca", "biblioteca"],
      ["Equipe editorial", "equipe"],
      ["Aprovações", "aprovacoes"],
      ["Desempenho", "desempenho"],
      ["Contas conectadas", "contas"],
      ["Comentários", "comentarios"],
      ["Menções", "mencoes"],
      ["Avaliações e reputação", "avaliacoes"],
    ]) {
      await escolherSecao(page, name);
      await page.waitForURL((url) => url.searchParams.get("section") === id);

      if (id === "equipe")
        await page.getByLabel("Objetivo e orientações").waitFor();
      if (id === "aprovacoes")
        await page.getByText("Aprovação no portal", { exact: true }).waitFor();
      await report(id);
      if (id === "criar")
        await page.locator("#wp-social-caption").fill("Revisão do Estúdio");
    }
    await escolherSecao(page, "Criar conteúdo");
    assert.equal(
      await page.locator("#wp-social-caption").inputValue(),
      "Revisão do Estúdio",
    );
    await escolherSecao(page, "Automações");
    await page.getByText("Sair do Estúdio?", { exact: true }).waitFor();
    await page
      .getByRole("button", { name: "Cancelar", exact: true })
      .last()
      .click();
    assert.equal(
      await page.locator("#wp-social-caption").inputValue(),
      "Revisão do Estúdio",
    );
    await visit("/redes-sociais");
    const menu = page.getByRole("navigation", {
      name: "Seções de redes sociais",
    });
    // O aviso global de SLA é assíncrono e desloca todo o main.
    const position = () =>
      menu.evaluate((nav) => {
        const { x, y, width } = nav.getBoundingClientRect();
        const main = nav.closest("main").getBoundingClientRect();
        return { x: x - main.x, y: y - main.y, width };
      });
    const before = await position();
    const documentStart = await page.evaluate(() => performance.timeOrigin);
    await escolherSecao(page, "Automações");
    await page.waitForURL("**/automacoes-instagram");
    await report("automacoes");
    assert.equal(
      await page.evaluate(() => performance.timeOrigin),
      documentStart,
    );
    const after = await position();
    for (const axis of ["x", "y", "width"]) {
      assert.ok(
        Math.abs(after[axis] - before[axis]) <= 2,
        `Menu em ${width}px mudou ${axis} de ${before[axis]} para ${after[axis]}`,
      );
    }
    await escolherSecao(page, "Visão geral");
    await page.getByText("Próximas publicações", { exact: true }).waitFor();
  }
  await page.setViewportSize({ width: 1440, height: 940 });
  await visit("/marketing?section=social&keyId=local");
  assert.equal(new URL(page.url()).pathname, "/redes-sociais");
  await page.locator("#wp-social-caption").waitFor();
  await visit("/marketing");
  assert.equal(await page.getByText("Ligações",{exact:true}).count(),0);
  await page
    .getByRole("button", { name: "Desempenho das redes", exact: true })
    .click();
  await page.getByLabel("Perfil para análise").waitFor();
  assert.deepEqual(problems, []);
  console.log("Navegação integrada OK");
} finally {
  await browser.close();
}
