// Somente leitura no simulador local. Nenhuma chamada a serviços externos.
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

  const shot = async (label, width) => {
    await page.waitForTimeout(240);
    const overflow = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          'main,main nav,main [class*="settings-shell_content"],main [class*="wp-module-body"]',
        ),
      ]
        .filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 2)
        .map((e) => [e.className, e.scrollWidth, e.clientWidth]),
    );
    if (overflow.length) problems.push([label, width, overflow]);
    if (output)
      await page.screenshot({
        path: join(output, label + "-" + width + ".png"),
      });
    console.log(width, label, JSON.stringify(overflow));
  };
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await visit("/onboarding");
    await page
      .getByRole("progressbar", { name: "Etapas concluídas" })
      .waitFor();
    await shot("guia", width);
    await page.locator('main a[href="/settings"]').first().click();
    await page.waitForURL("**/settings");
    await page.getByRole("heading", { name: "Visão geral" }).first().waitFor();
    await shot("configuracoes", width);
    const nav = page.getByRole("navigation", {
      name: "Configurações",
      exact: true,
    });
    if (width < 768) await nav.getByRole("button").first().click();
    await nav.getByLabel("Buscar configuração").fill("módulos");
    await nav.locator('a[href="/settings/modules"]').click();
    const input = page.getByLabel("Buscar módulo", { exact: true });
    await input.waitFor();
    for (const term of ["Instagram", "redes sociais"]) {
      await input.fill(term);
      await page
        .getByRole("heading", {
          name: "Redes sociais · Automações do Instagram",
          exact: true,
        })
        .waitFor();
    }
    await shot("modulos", width);
    for (const section of [
      "ai",
      "team",
      "appearance",
      "branding",
      "channels",
      "calendar",
      "funnels",
      "templates",
      "quick-replies",
    ]) {
      const res = await page.goto(origin + "/settings/" + section, {
        waitUntil: "domcontentloaded",
      });
      if (!res.ok()) problems.push([section, res.status()]);
      await shot(section, width);
    }
    await visit("/redes-sociais?section=criar");
    await page
      .getByRole("button", { name: "Estúdio Criativo", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Configurar IA de imagens", exact: true })
      .click();
    const source = page.getByLabel("Conexão para imagens");
    for (const [provider, model] of [
      ["openai", "gpt-image-2.6-sunburst"],
      ["openrouter", "google/gemini-3-pro-image"],
    ]) {
      await source.selectOption(provider);
      const preset = page.getByLabel("Modelo de imagem padrão");
      await preset.selectOption(model);
      assert.equal(
        await page.getByLabel("Identificador do modelo de imagem").inputValue(),
        model,
      );
      await shot(provider, width);
    }
  }
  assert.deepEqual(problems, []);
  console.log("OK");
} finally {
  await browser.close();
}
