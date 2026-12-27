// Executar apenas com o seed local de demonstração (funil, empresas, conversas).
// node --env-file=.env.local-test scripts/local/testar-pwa.mjs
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
  page.on("pageerror", (error) => errors.push(error.message));
  const title = page.getByRole("heading", {
    name: "Instalar CRM",
    exact: true,
  });
  const device = page.getByRole("combobox", {
    name: "Dispositivo",
    exact: true,
  });
  const installed = page.getByText("CRM instalado neste dispositivo", {
    exact: true,
  });
  const shortcuts = page.getByRole("navigation", { name: "Atalhos do CRM" });
  const checkWidth = async () => {
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      "Rolagem horizontal na tela de instalação",
    );
  };
  await ctx.addInitScript(() => {
    Object.defineProperty(navigator, "standalone", {
      get: () => sessionStorage.getItem("simular-pwa") === "1",
    });
  });
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
    await page.goto(site + "/settings/apps", {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });
    await title.waitFor();
    await device.waitFor();
    const topics = page.getByRole("group", { name: "Avisos da minha conta" });
    await topics.waitFor();
    assert.equal(await topics.getByRole("checkbox").count(), 5);
    if (width === 390) {
      const prefs = site + "/api/pwa/push";
      const original = await (await ctx.request.get(prefs)).json();
      assert.equal(original.publicKey, null);
      const control = topics.getByRole("checkbox", {
        name: "Reuniões próximas",
      });
      const prior = await control.isChecked();
      try {
        await control.click();
        await page.getByText("Preferências salvas.", { exact: true }).waitFor();
        await page.reload({ waitUntil: "domcontentloaded" });
        await control.waitFor();
        assert.equal(await control.isChecked(), !prior);
        await topics.scrollIntoViewIfNeeded();
        if (process.env.PWA_SCREENSHOTS)
          await page.screenshot({
            path: process.env.PWA_SCREENSHOTS + "/preferencias.png",
          });
        const manifest = await (
          await ctx.request.get(site + "/manifest.webmanifest")
        ).json();
        assert.equal(
          await page
            .locator('meta[name="theme-color"]')
            .first()
            .getAttribute("content"),
          manifest.theme_color,
        );
      } finally {
        const restored = await ctx.request.post(prefs, {
          headers: { origin: site },
          data: { topics: original.topics },
        });
        assert.ok(restored.ok());
        assert.deepEqual((await restored.json()).topics, original.topics);
      }
      console.log(
        "Preferências por conta e cor da instalação OK · preferências originais restauradas",
      );
    }
    assert.equal(await shortcuts.count(), 0);
    if (width < 768)
      await page
        .getByRole("button", { name: "Abrir menu", exact: true })
        .click();
    await page
      .getByRole("button", { name: "Sua conta", exact: true })
      .filter({ visible: true })
      .first()
      .click();
    await page
      .getByRole("dialog", { name: "Sua conta" })
      .getByRole("button", { name: "Instalar CRM", exact: true })
      .filter({ visible: true })
      .last()
      .click();
    const modal = page.getByRole("dialog", { name: "Instalar CRM" });
    await modal.getByRole("combobox").selectOption("ios");
    if (process.env.PWA_SCREENSHOTS)
      await page.screenshot({
        path: process.env.PWA_SCREENSHOTS + "/instalar-" + width + ".png",
      });
    await modal.getByRole("button", { name: "Fechar janela" }).click();
    await page.reload({ waitUntil: "domcontentloaded", timeout: 30000 });
    await device.waitFor();
    for (const [id, step] of [
      ["android", "Abra este CRM no Chrome."],
      ["ios", "Abra este CRM no Safari e toque em Compartilhar."],
      ["mac", "Abra este CRM no Safari."],
      ["desktop", "Abra este CRM no Chrome ou no Edge."],
    ]) {
      await device.selectOption(id);
      await page.getByText(step, { exact: false }).first().waitFor();
      await checkWidth();
    }
    await page.evaluate(() => {
      window.prompts = 0;
      window.dispatchEvent(
        Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
          async prompt() {
            window.prompts++;
          },
          userChoice: Promise.resolve({ outcome: "accepted" }),
        }),
      );
    });
    await page
      .getByRole("button", { name: "Instalar agora", exact: true })
      .click();
    assert.equal(await page.evaluate(() => window.prompts), 1);
    await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
    await installed.waitFor();
    await page.evaluate(() => sessionStorage.setItem("simular-pwa", "1"));
    await page.reload({ waitUntil: "domcontentloaded", timeout: 30000 });
    await installed.waitFor();
    assert.equal(await device.count(), 0);
    if (width < 768) {
      await shortcuts.getByRole("button", { name: "Mais" }).waitFor();
      assert.equal(await shortcuts.getByRole("link").count(), 4);
    } else {
      assert.equal(await shortcuts.count(), 0);
    }
    await checkWidth();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    if (process.env.PWA_SCREENSHOTS)
      await page.screenshot({
        path: process.env.PWA_SCREENSHOTS + "/pwa-" + width + ".png",
      });
    await ctx.setOffline(true);
    try {
      const offline = await page.reload({ waitUntil: "domcontentloaded" });
      assert.equal(offline.status(), 503);
      await page.getByRole("heading", { name: "Sem conexão" }).waitFor();
      await page.getByRole("button", { name: "Tentar novamente" }).waitFor();
      assert.equal(await title.count(), 0);
      await checkWidth();
    } finally {
      await ctx.setOffline(false);
    }
    await installed.waitFor({ timeout: 15000 });
    await page.evaluate(() => sessionStorage.removeItem("simular-pwa"));
    console.log(
      width + "px OK · instalação simulada, atalhos, offline e reconexão",
    );
  }
  // Exercita a interface sem pedir permissão real, assinar ou enviar ao provedor.
  await page.setViewportSize({ width: 320, height: 640 });
  await page.evaluate(() => sessionStorage.setItem("simular-pwa", "1"));
  await page.addInitScript(() => {
    window.localChecks = { permission: 0, alerts: 0, badges: [] };
    navigator.clearAppBadge = async () => window.localChecks.badges.push(0);
    navigator.setAppBadge = async (n) => window.localChecks.badges.push(n);
    Object.defineProperty(Notification, "permission", {
      configurable: true,
      get: () => "default",
    });
    Notification.requestPermission = async () => {
      window.localChecks.permission++;
      return "granted";
    };
    ServiceWorkerRegistration.prototype.showNotification = async (
      title,
      data,
    ) => {
      if (title === "Teste de avisos" && data.silent)
        window.localChecks.alerts++;
    };
  });
  await page.route("**/api/conversations", async (r) => {
    const response = await r.fetch();
    const body = await response.json();
    const candidate = body.conversations.find(
      (item) => !item.archived && !item.group,
    );
    assert.ok(candidate);
    body.conversations = [{ ...candidate, unreadCount: 7 }];
    await r.fulfill({ response, json: body });
  });
  await page.route("**/api/pwa/version", (r) =>
    r.fulfill({ json: { version: "9.9.9" } }),
  );
  await page.goto(site + "/perfil", {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });
  await page.getByText("Atualização disponível", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Atualizar", exact: true }).click();
  const confirmation = page.getByRole("dialog", { name: "Atualizar CRM?" });
  await page.waitForFunction(() => window.localChecks.badges.at(-1) === 7);
  assert.equal(await page.evaluate(() => window.localChecks.badges[0]), 7);
  await ctx.setOffline(true);
  try {
    await page.waitForFunction(() => !navigator.onLine);
    await confirmation.getByRole("button", { name: "Recarregar" }).click();
    await confirmation.getByText(/Sem conexão/).waitFor();
  } finally {
    await ctx.setOffline(false);
  }
  await confirmation.getByRole("button", { name: "Agora não" }).click();
  await page
    .getByText("Atualização disponível", { exact: true })
    .waitFor({ state: "hidden" });
  await page.unroute("**/api/conversations");
  assert.equal(await page.evaluate(() => window.localChecks.permission), 0);
  const localTest = page.getByRole("button", { name: "Testar aviso local" });
  await localTest.click();
  await page.getByText(/Teste solicitado ao dispositivo/).waitFor();
  assert.deepEqual(
    await page.evaluate(() => [
      window.localChecks.permission,
      window.localChecks.alerts,
    ]),
    [1, 1],
  );
  await checkWidth();
  if (process.env.PWA_SCREENSHOTS)
    await page.screenshot({
      path: process.env.PWA_SCREENSHOTS + "/teste-local.png",
    });
  await page.unroute("**/api/pwa/version");
  console.log(
    "PWA OK · adiamento da atualização, indicador e teste local simulados",
  );
  const changes = [];
  await page.route("**/api/pwa/push", (route) => {
    if (route.request().method() === "POST")
      changes.push(route.request().postDataJSON().enabled);
    return route.fulfill({
      json: {
        enabled: changes.at(-1) ?? false,
        publicKey: "B" + "A".repeat(86),
      },
    });
  });
  await page.addInitScript(() => {
    let permission = "default";
    Object.defineProperty(Notification, "permission", {
      configurable: true,
      get: () => permission,
    });
    Notification.requestPermission = async () => (permission = "granted");
    let stored = null;
    PushManager.prototype.getSubscription = async () => stored;
    PushManager.prototype.subscribe = async (options) =>
      (stored = {
        options,
        endpoint: "https://example.invalid/",
        unsubscribe: async () => {
          stored = null;
          return true;
        },
      });
  });
  await page.goto(site + "/perfil", {
    waitUntil: "domcontentloaded",
    timeout: 30000,
  });
  await page
    .getByRole("button", { name: "Ativar avisos", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Desativar avisos", exact: true })
    .click();
  await page.getByText("Avisos em segundo plano desativados.").waitFor();
  assert.deepEqual(changes, [true, false]);
  console.log("Meu perfil OK · adesão e cancelamento simulados");

  const button = (name) => page.getByRole("button", { name, exact: true });
  for (const name of ["Editar nome", "Alterar e-mail", "Alterar senha"]) {
    await button(name).click();
    const editor = page.getByRole("dialog", { name, exact: true });
    await editor.waitFor();
    if (name === "Alterar senha") {
      await editor.locator("#current").fill("apenas-teste");
      await editor.locator("#new-password").fill("exemplo-01");
      await editor.locator("#confirmation").fill("exemplo-02");
      await editor.getByRole("button", { name, exact: true }).click();
      await editor.getByText("As senhas precisam ser iguais.").waitFor();
    }
    await page.keyboard.press("Escape");
    await editor.waitFor({ state: "detached" });
    assert.ok(await button(name).evaluate((el) => document.activeElement === el));
  }

  const theme = () => page.locator("html").getAttribute("data-theme");
  const originalTheme = await theme();
  const next = originalTheme === "dark" ? "Claro" : "Escuro";
  await button(next).click();
  assert.notEqual(await theme(), originalTheme);
  await page.reload({ waitUntil: "domcontentloaded" });
  await button(next).waitFor();
  assert.equal(await button(next).getAttribute("aria-pressed"), "true");
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await checkWidth();
    assert.ok(await page.locator(".wp-module-body").evaluate(
      el => el.scrollWidth <= el.clientWidth + 1
    ), "Meu perfil excedeu a largura de " + width + " px");
  }
  console.log("Meu perfil OK · edição, validação, teclado e tema pessoal");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
