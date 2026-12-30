// node --env-file=.env.local-test scripts/local/testar-cores-etapas.mjs
// Usa apenas o simulador local. Cria e remove uma etapa vazia, sem tocar nos negócios.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";

const origin = "http://127.0.0.1:3220";
const { LOCAL_ADMIN_EMAIL: email, LOCAL_ADMIN_PASSWORD: password } = process.env;
assert.ok(email && password, "Informe as credenciais de demonstração local.");
const name = "Teste de cor " + randomUUID().slice(0, 8);
const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({
  baseURL: origin, viewport: { width: 1440, height: 980 }, serviceWorkers: "block",
});
context.setDefaultTimeout(12000);
const { request } = context;
const button = (page, label) => page.getByRole("button", { name: label, exact: true });
const column = page => page.locator('section[data-colored][aria-label="' + name + '"]');
const endpoint = "/api/pipeline/stages";
let id;
async function checkColor(page, color, rgb) {
  const header = column(page).locator("header");
  await header.waitFor();
  await page.waitForFunction(({ name, color }) => {
    const el = document.querySelector('section[data-colored][aria-label="' + name + '"]');
    return el && el.style.getPropertyValue("--stage-color") === color;
  }, { name, color });
  const actual = await header.evaluate(el => {
    const style = getComputedStyle(el);
    return { line: style.boxShadow, background: style.backgroundColor };
  });
  console.log("Cor gravada", color, "Cabeçalho", actual);
  assert.ok(actual.line.includes(rgb), "A faixa não mostra a cor gravada");
  assert.notEqual(actual.background, "rgba(0, 0, 0, 0)");
  return actual.background;
}
async function edit(page) {
  if (!(await button(page, "Etapas").isVisible())) await button(page, "Ações").click();
  await button(page, "Etapas").click();
  const dialog = page.getByRole("dialog", { name: "Gerenciar etapas" });
  await button(dialog, "Cor e emoji de " + name).click();
  return dialog;
}
async function save(page, dialog, label) {
  const patched = page.waitForResponse(r => r.url() === origin + endpoint + "/" + id && r.request().method() === "PATCH");
  await button(dialog, label).click();
  const response = await patched;
  assert.equal(response.status(), 200);
  return (await response.json()).stage;
}
try {
  const login = await request.post("/api/auth/sign-in/email", {
    headers: { origin }, data: { email, password }, maxRedirects: 0,
  });
  assert.equal(login.status(), 200);
  await context.route("**/*", route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const board = await request.get("/api/pipeline/board");
  assert.equal(board.status(), 200);
  const { funnels } = await board.json();
  const created = await request.post(endpoint, {
    headers: { origin }, data: { name, funnelId: funnels[0].id, color: "#7c3aed", emoji: "🎯" },
  });
  assert.equal(created.status(), 201);
  const { stage } = await created.json();
  assert.equal(stage.name, name);
  id = stage.id;
  const page = await context.newPage();
  await page.goto("/pipeline", { waitUntil: "domcontentloaded" });
  const violet = await checkColor(page, "#7c3aed", "rgb(124, 58, 237)");
  const other = await context.newPage();
  await other.goto("/pipeline", { waitUntil: "domcontentloaded" });
  await column(other).waitFor();
  let dialog = await edit(page);
  await button(dialog, "Azul").click();
  await button(dialog, "Cancelar").click();
  await button(dialog, "Concluir").click();
  await checkColor(page, "#7c3aed", "rgb(124, 58, 237)");

  dialog = await edit(page);
  await button(dialog, "Rosa").click();
  const updated = await save(page, dialog, "Aplicar");
  assert.equal(updated.color, "#db2777");
  assert.equal(updated.emoji, "🎯");
  await button(dialog, "Concluir").click();
  const pink = await checkColor(page, "#db2777", "rgb(219, 39, 119)");
  assert.notEqual(pink, violet);
  await checkColor(other, "#db2777", "rgb(219, 39, 119)");
  console.log("Aplicar, cancelar e atualização da segunda aba confirmados.");

  dialog = await edit(page);
  await dialog.getByLabel("Cor personalizada", { exact: true }).fill("#1082fa");
  await dialog.getByLabel("Emoji personalizado").fill("inválido");
  assert.ok(await button(dialog, "Salvar e concluir").isDisabled());
  await button(dialog, "Ícone padrão").click();
  const custom = await save(page, dialog, "Salvar e concluir");
  assert.equal(custom.color, "#1082fa");
  assert.equal(custom.emoji, null);
  await dialog.waitFor({ state: "hidden" });
  await page.reload({ waitUntil: "domcontentloaded" });
  await checkColor(page, "#1082fa", "rgb(16, 130, 250)");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByLabel("Etapa do funil", { exact: true }).selectOption(id);
  await page.evaluate(() => document.documentElement.dataset.theme = "dark");
  await checkColor(page, "#1082fa", "rgb(16, 130, 250)");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  console.log("Cor personalizada, recarga, ícone padrão e celular no tema escuro confirmados.");

  dialog = await edit(page);
  await button(dialog, "Cor padrão").click();
  assert.equal((await save(page, dialog, "Salvar e concluir")).color, null);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByLabel("Etapa do funil", { exact: true }).selectOption(id);
  await column(page).waitFor();
  assert.equal(await column(page).getAttribute("data-colored"), "false");
  assert.equal(await column(page).locator("header").evaluate(e => getComputedStyle(e).boxShadow), "none");
  console.log("Cor padrão restaurada após recarga.");
} finally {
  try {
    if (id) {
      const removed = await request.delete(endpoint + "/" + encodeURIComponent(id), { headers: { origin } });
      assert.equal(removed.status(), 200);
      console.log("Etapa temporária removida.");
    }
  } finally {
    await browser.close();
  }
}
