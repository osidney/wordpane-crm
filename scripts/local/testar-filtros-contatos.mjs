// Use o simulador de demonstração. O teste simula as etiquetas e bloqueia gravações no catálogo.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const site = "http://127.0.0.1:3220";
assert.equal(execFileSync("docker", [
  "exec", "wordpane-crm-local-app-1", "printenv", "WORDPANE_LOCAL_SIMULATOR",
], { encoding: "utf8" }).trim(), "1");
assert.ok(process.env.LOCAL_ADMIN_EMAIL && process.env.LOCAL_ADMIN_PASSWORD);
const output = process.env.VISUAL_DIR;
if (output) await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
try {
  const ctx = await browser.newContext({
    serviceWorkers: "block", reducedMotion: "reduce", viewport: { width: 1664, height: 1000 },
  });
  await ctx.route("**/*", route => new URL(route.request().url()).origin === site
    ? route.continue() : route.abort());
  const login = await ctx.request.post(site + "/api/auth/sign-in/email", {
    headers: { origin: site },
    data: { email: process.env.LOCAL_ADMIN_EMAIL, password: process.env.LOCAL_ADMIN_PASSWORD },
  });
  assert.equal(login.status(), 200);
  const page = await ctx.newPage();
  page.setDefaultTimeout(18000);
  const errors = [];
  page.on("pageerror", err => errors.push(err.name));
  const button = name => page.getByRole("button", { name, exact: true });
  const filters = page.locator("#contact-filters");
  const picker = page.getByRole("dialog", { name: "Filtrar por etiquetas" });
  const trigger = filters.getByRole("button", { name: /^Filtrar por etiquetas/ });
  const directory = page.locator('[aria-label="Diretório de contatos"] > [aria-busy=false]');
  async function shot(file) {
    if (!output) return;
    await page.mouse.move(1,1);
    const close = button("Fechar aviso").first();
    if (await close.isVisible()) await close.click();
    await page.screenshot({ path: join(output, file + ".png"), animations: "disabled" });
  }
  const labels = ["Cliente ativo", "Proposta enviada", "Pós-venda", "Primeiro contato"].map((name,i) => ({
    name, category: i % 2 ? "Comercial" : "Relacionamento", color: i+1,
    id: "b2ce1a54-7913-4448-9d37-30cd1fadf20" + i, count: 0, won: 0,
  }));
  let mode = "edit";
  await page.route(site + "/api/labels", route => {
    if (route.request().method() !== "GET") return route.fulfill({ status: 405 });
    return route.fulfill({ json: {
      labels: mode === "empty" ? [] : labels, links: {}, rules: [], views: [],
      edit: mode !== "read", admin: mode !== "read", sales: false,
    } });
  });
  await page.goto(site + "/contacts", { waitUntil: "domcontentloaded" });
  await directory.waitFor();
  assert.equal(await page.getByText("Espaço de trabalho", { exact: true }).count(), 0);
  await button("Recolher menu").click();
  await button("Buscar módulo").click();
  await page.getByLabel("Pesquisar módulos").waitFor();
  await page.keyboard.press("Escape");
  await button("Expandir menu").click();
  await button("Filtros de contatos").click();
  await trigger.waitFor();
  for (const width of [1664, 1280, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: width > 1000 ? 1000 : 844 });
    await page.waitForTimeout(350);
    const boxes = await filters.locator("select,button[aria-haspopup=dialog]").evaluateAll(
      nodes => nodes.map(node => node.getBoundingClientRect().toJSON())
    );
    assert.equal(boxes.length, 3);
    const basis = boxes[0];
    for (const size of boxes) {
      assert.ok(Math.abs(size.height - basis.height) <= 2);
      assert.ok(Math.abs(size.width - basis.width) <= 2);
      if (width >= 1024) assert.ok(Math.abs(size.y - basis.y) <= 1);
      else if (width < 600) assert.ok(Math.abs(size.x - basis.x) <= 1);
    }
    assert.equal(await filters.evaluate(el => el.scrollWidth - el.clientWidth), 0);
    console.log(width, "px, campos alinhados");
    if (width === 1664 || width === 390) await shot("filtros-" + width);
    if (width === 320 || width === 390) {
      await trigger.click();
      await picker.waitFor();
      assert.equal(await picker.evaluate(el => el.scrollWidth - el.clientWidth), 0);
      if (width === 390) await shot("etiquetas-390");
      await page.keyboard.press("Escape");
      await picker.waitFor({ state:"hidden" });
    }
  }
  await page.setViewportSize({ width: 1664, height: 1000 });
  await trigger.click();
  await picker.getByLabel("Buscar etiqueta").fill("pos-venda");
  assert.equal(await picker.getByRole("checkbox").count(), 1);
  await picker.getByRole("checkbox").check();
  await picker.getByLabel("Buscar etiqueta").fill("");
  await picker.getByRole("checkbox", { name: /Cliente ativo/ }).check();
  await picker.getByRole("link", { name: "Gerenciar etiquetas" }).waitFor();
  await shot("etiquetas-1664");
  async function checkQuery(click, expected) {
    const res = page.waitForResponse(r => {
      const u = new URL(r.url());
      return u.pathname === "/api/contacts" && u.searchParams.has("directory");
    });
    await click();
    const response = await res;
    assert.equal(response.status(), 200);
    assert.deepEqual(new URL(response.url()).searchParams.getAll("label").sort(), expected);
    await directory.waitFor();
  }
  await checkQuery(() => button("Aplicar filtro (2)").click(), [labels[0].id, labels[2].id]);
  assert.ok((await trigger.innerText()).includes("2 etiquetas"));
  await checkQuery(() => filters.getByText("Limpar filtros").click(), []);
  await button("Filtros de contatos").click();
  await page.getByRole("checkbox", {name:/^Selecionar /}).first().check();
  const bulk = page.getByRole("group", { name:"Etiquetas em lote" });
  await bulk.getByLabel("Etiqueta", { exact:true }).selectOption(labels[0].id);
  assert.ok(await bulk.getByRole("button", { name:"Aplicar" }).isEnabled());
  await button("Desmarcar contatos").click();
  await bulk.waitFor({ state:"hidden" });
  for (mode of ["read", "empty"]) {
    await page.reload({ waitUntil:"domcontentloaded" });
    await directory.waitFor();
    await button("Filtros de contatos").click();
    await trigger.click();
    await picker.waitFor();
    assert.equal(await picker.getByRole("link").count(), mode === "read" ? 0 : 1);
    if (mode === "read") {
      await picker.getByRole("checkbox").first().check();
      assert.equal(await picker.getByText("Salvar como segmento").count(), 0);
    } else await picker.getByText("Nenhuma etiqueta cadastrada.").waitFor();
  }
  assert.deepEqual(errors, []);
  console.log("Busca, seleção, limpeza, lote, leitura e catálogo vazio conferidos.");
} finally {
  await browser.close();
}

