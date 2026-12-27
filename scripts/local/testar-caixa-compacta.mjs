// Valida os controles locais usando uma conversa de demonstração. Não envia mensagens.
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";

const origin = "http://127.0.0.1:3220";
assert.equal(execFileSync("docker", [
  "exec", "wordpane-crm-local-app-1", "printenv", "WORDPANE_LOCAL_SIMULATOR",
], {encoding:"utf8"}).trim(), "1");
assert.ok(process.env.LOCAL_ADMIN_EMAIL && process.env.LOCAL_ADMIN_PASSWORD);

const browser = await chromium.launch({channel:"chrome"});
try {
  const ctx = await browser.newContext({
    serviceWorkers:"block", reducedMotion:"reduce", viewport:{width:1600,height:970},
  });
  await ctx.route("**/*", route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
  const login = await ctx.request.post(origin + "/api/auth/sign-in/email", {
    headers:{origin},
    data:{email:process.env.LOCAL_ADMIN_EMAIL,password:process.env.LOCAL_ADMIN_PASSWORD},
  });
  assert.equal(login.status(), 200);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.name));
  page.setDefaultTimeout(12000);
  const button = name => page.getByRole("button",{name,exact:true}).first();
  const pick = () => page.locator("[data-lista-chats]").getByText(
    process.env.LOCAL_TEST_CONTACT || "Marina Costa", {exact:true}
  ).first().click();
  const details = page.locator("#conversation-details");
  const rail = page.getByRole("region",{name:"Conversas minimizadas"});
  await page.goto(origin + "/inbox", {waitUntil:"domcontentloaded"});
  await pick();
  await details.waitFor();
  const editor = page.locator('textarea[aria-label="Mensagem"]:visible');
  const canWrite = await editor.count() && await editor.isEditable();
  const draft = "Teste local do rascunho";
  if (canWrite) await editor.fill(draft);
  await button("Minimizar conversas").click();
  await rail.waitFor();
  const current = rail.locator('button[aria-current="true"]');
  assert.ok(await current.getAttribute("aria-label"));
  await current.focus();
  await current.press("ArrowUp");
  assert.ok(await rail.locator('button:focus').count());
  await button("Modo foco").click();
  await details.waitFor({state:"hidden"});
  await button("Sair do foco").waitFor();
  await page.keyboard.press("Escape");
  await details.waitFor();
  await rail.waitFor();
  if (canWrite) {
    assert.equal(await editor.inputValue(),draft);
    await editor.fill("");
  }
  await button("Ocultar painel").click();
  await page.reload({waitUntil:"domcontentloaded"});
  await rail.waitFor();
  await button("Expandir conversas").click();
  await pick();
  await button("Mostrar detalhes").click();
  for (const name of ["Comercial","Integrações","Atendimento"]) {
    await details.getByRole("button",{name,exact:true}).click();
  }
  await button("Buscar nesta conversa").click();
  const search = page.getByRole("textbox", {name:"Buscar nesta conversa"});
  await search.fill("zzzzzz_sem_resultado");
  assert.ok(await button("Resultado anterior").isDisabled());
  await search.press("Escape");
  await search.waitFor({state:"hidden"});
  console.log("Lista, foco, persistência, abas e busca conferidos. Rascunho editável", Boolean(canWrite));
  for (const width of [1366,1280,1024,768,390,320]) {
    await page.setViewportSize({width,height:820});
    await page.waitForTimeout(240);
    const overflow = await page.locator(".wp-inbox, main, .wp-contact-actions").evaluateAll(
      elements => elements.filter(e => e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1).map(e => e.tagName)
    );
    assert.deepEqual(overflow, [], "Largura excedida a " + width + " px");
    if (width < 1280) {
      await button("Mostrar detalhes").click();
      await details.waitFor();
      assert.equal(await details.getAttribute("aria-modal"),"true");
      await page.keyboard.press("Escape");
      await details.waitFor({state:"hidden"});
      await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Mostrar detalhes");
    }
    console.log("OK",width);
  }
  await button("Voltar para as conversas").click();
  await button("Minimizar conversas").click();
  await rail.waitFor();
  await button("Expandir conversas").click();
  await page.getByLabel("Buscar conversa",{exact:true}).waitFor();
  assert.equal(await page.getByLabel("Buscar conversa",{exact:true}).count(),1);
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
