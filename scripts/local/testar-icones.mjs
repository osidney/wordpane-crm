// Teste de geometria no simulador local. Não altera perfis ou avisos no servidor.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";

const origin = "http://127.0.0.1:3220";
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
const { LOCAL_ADMIN_EMAIL: email, LOCAL_ADMIN_PASSWORD: password } =
  process.env;
assert.ok(email && password);

const browser = await chromium.launch({ channel: "chrome" });
const ctx = await browser.newContext({
  serviceWorkers: "block",
  reducedMotion: "reduce",
});
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (err) => errors.push(err.message));
page.setDefaultTimeout(10000);
const widths = [1512, 1280, 1024, 1023, 768, 390, 320];
const sizes = async (width) => page.setViewportSize({ width, height: 900 });
const button = page.locator("button.wp-notification-button:visible");
const refresh = () =>
  page.evaluate(() =>
    window.dispatchEvent(new Event("action-reminders-changed")),
  );

try {
  const auth = await ctx.request.post(origin + "/api/auth/sign-in/email", {
    headers: { origin },
    data: { email, password },
  });
  assert.equal(auth.status(), 200);
  let count = 8;
  await ctx.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/api/conversations")
      return route.fulfill({ json: { conversations: [] } });
    if (url.pathname === "/api/pipeline/action-reminders") {
      return route.fulfill({
        json: Array.from({ length: count }, (_, id) => ({
          id: String(id),
          contact: "Exemplo",
          kind: "task",
          version: 1,
          action: "Revisar tarefa",
          due: new Date().toISOString(),
        })),
      });
    }
    return route.continue();
  });
  await page.goto(origin + "/meu-dia", { waitUntil: "domcontentloaded" });
  await page
    .getByRole("button", { name: "Notificações (8)", exact: true })
    .first()
    .waitFor();
  for (count of [8, 0, 100]) {
    await refresh();
    const name = count ? `Notificações (${count})` : "Notificações";
    await page.getByRole("button", { name, exact: true }).first().waitFor();
    for (const width of widths) {
      await sizes(width);
      const where = width >= 1024 ? "main" : ".crm-mobile-bar";
      await page.locator(where + " button.wp-notification-button").waitFor();
      assert.equal(await page.locator("button.wp-notification-button").count(), 1);
      const [dx, dy, text] = await button.evaluate((el) => {
        const b = el.getBoundingClientRect();
        const icon = el.querySelector("svg").getBoundingClientRect();
        return [
          icon.x + icon.width / 2 - b.x - b.width / 2,
          icon.y + icon.height / 2 - b.y - b.height / 2,
          el.textContent,
        ];
      });
      assert.ok(
        Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5,
        `Sino em ${width}px, desvio ${dx}, ${dy}${count ? " com contador" : ""}`,
      );
      assert.equal(text, count > 99 ? "99+" : count ? String(count) : "");
    }
    console.log(
      "Sino centralizado em",
      widths.length,
      "larguras com",
      count,
      "avisos",
    );
  }
  await button.click();
  const center = page.getByRole("dialog", { name: /Notificações/ });
  await center.waitFor();
  await sizes(widths[0]);
  await page.locator("main button.wp-notification-button").waitFor();
  assert.ok(await center.isVisible(), "A central deve continuar aberta ao mudar de largura");
  await page.keyboard.press("Escape");
  await center.waitFor({ state: "hidden" });
  count = 0;
  for (const path of ["/meu-dia?aba=adiadas", "/perfil", "/settings/team", "/suporte", "/inbox", "/tarefas"]) {
    const res = await page.goto(origin + path, { waitUntil: "domcontentloaded" });
    assert.equal(res.status(), 200, path);
    await page.locator("main h1").first().waitFor();
    for (const width of [390, 1280]) {
      await sizes(width);
      assert.equal(await page.locator("button.wp-notification-button").count(), 0,
        "Sino indevido em " + path + " a " + width + "px");
    }
  }
  console.log("Central restrita aos atalhos de Meu dia e à barra móvel dessa tela");
  await sizes(widths[0]);
  await page.goto(origin + "/redes-sociais", { waitUntil: "domcontentloaded" });
  const picker = page
    .getByRole("button", { name: /Todos os perfis|@exemplo/ })
    .first();
  await picker.click();
  const search = page.getByRole("searchbox", { name: "Buscar perfil" });
  await search.fill("@exemplo");
  await page.getByRole("button", { name: /Instagram @exemplo/ }).click();
  const selected = page.getByRole("button", {
    expanded: false,
    name: /Instagram @exemplo/,
  });
  const expected = [
    "Facebook",
    "Google",
    "Instagram",
    "LinkedIn",
    "Pinterest",
    "YouTube",
  ];
  for (const width of widths) {
    await sizes(width);
    await selected.waitFor();
    const badge = await selected
      .getByRole("img", { name: "Instagram", exact: true })
      .boundingBox();
    assert.equal(badge.width, badge.height, `Perfil selecionado em ${width}px`);
    await selected.click();
    await search.waitFor();
    const profiles = await search
      .locator("../..")
      .locator('button[aria-pressed] > [role="img"]')
      .evaluateAll((icons) =>
        icons.map((el) => {
          const b = el.getBoundingClientRect();
          return {
            name: el.getAttribute("aria-label"),
            width: b.width,
            height: b.height,
          };
        }),
      );
    assert.deepEqual(profiles.map((p) => p.name).sort(), expected);
    for (const profile of profiles) {
      assert.ok(
        profile.width > 0 &&
          profile.width === profile.height &&
          profile.width === badge.width,
        `${profile.name} em ${width}px: ${profile.width} x ${profile.height}`,
      );
    }
    await page.keyboard.press("Escape");
    await search.waitFor({ state: "hidden" });
  }
  console.log(
    "Seis marcas quadradas no seletor e na lista em",
    widths.length,
    "larguras",
  );
  assert.deepEqual(errors, []);
} finally {
  await ctx.request
    .post(origin + "/api/auth/sign-out", { headers: { origin } })
    .catch(() => {});
  await browser.close();
}
