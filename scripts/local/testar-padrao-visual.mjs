// Somente leitura no simulador local. Nenhuma chamada a serviços externos.
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { join } from "node:path";

const origin = "http://127.0.0.1:3220";
const routes = [
  "meu-dia", "inbox", "tarefas", "agenda", "pipeline", "contacts", "emails",
  "propostas", "campanhas", "formularios", "recorrencias", "results", "agent",
  "follow-up", "projetos", "automacoes-instagram", "servicos", "contratos",
  "notas-fiscais", "cursos", "marketing", "inteligencia", "settings", "perfil",
  "onboarding", "prospeccao", "redes-sociais","redes-sociais?section=criar",
];
const output = process.env.VISUAL_DIR;
const problems = [];
assert.equal(execFileSync("docker", [
  "exec", "wordpane-crm-local-app-1", "printenv", "WORDPANE_LOCAL_SIMULATOR",
], { encoding: "utf8" }).trim(), "1");
assert.ok(process.env.LOCAL_ADMIN_EMAIL && process.env.LOCAL_ADMIN_PASSWORD);
if (output) await mkdir(output, { recursive: true });

const browser = await chromium.launch({ channel: "chrome" });
try {
  const ctx = await browser.newContext({ serviceWorkers: "block", reducedMotion: "reduce" });
  await ctx.route("**/*", route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
  const login = await ctx.request.post(origin + "/api/auth/sign-in/email", {
    headers: { origin },
    data: { email: process.env.LOCAL_ADMIN_EMAIL, password: process.env.LOCAL_ADMIN_PASSWORD },
  });
  assert.equal(login.status(), 200);
  await ctx.route(origin + "/api/tasks/workspace", route => route.request().method() === "PUT"
    ? route.fulfill({json:{revision:route.request().postDataJSON().revision+1}})
    : route.fallback());
  const page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror", e => problems.push([new URL(page.url()).pathname, e.name]));
  for (const path of routes) {
    await page.setViewportSize({ width: 1440, height: 940 });
    const res = await page.goto(origin + "/" + path, { waitUntil: "domcontentloaded", timeout: 30000 });
    if (!res?.ok() || new URL(page.url()).pathname !== "/" + path.split("?")[0]) {
      problems.push([path, res?.status(), "Rota indisponível ou redirecionada"]);
      continue;
    }
    await page.locator(".app-marco main").first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(620);
    // A hidratação das preferências troca os controles iniciais pela visão salva.
    if (path === "tarefas") {
      await page.locator('main [aria-label="Visualização"] button[aria-pressed="true"]').waitFor({timeout:15000});
      await page.getByText("Carregando tarefas…",{exact:true}).waitFor({state:"hidden"});
      await page.waitForTimeout(350);
    }
    const tabs = page.locator('main :is(.wp-section-tabs, .wp-tabs, .wp-workbar > nav, #mission-nav) > :is(button,a):visible,main nav button[class*="_trigger_"]:visible, main nav[class*="_mode_"] a:visible,main nav[class*="_menu_"] button:visible,main nav[aria-label="Período do Meu dia"] a:visible,main [aria-labelledby="inbox-list-title"] [aria-selected]:visible');
    if (["agent", "results", "inteligencia", "marketing", "campanhas", "propostas", "tarefas","recorrencias","formularios","contratos","servicos","automacoes-instagram","cursos","follow-up"].includes(path))
      await tabs.first().waitFor({timeout:15000});
    const count = await tabs.count();
    if (count) {
      for (const tab of await tabs.all()) {
        await tab.hover();
        await page.waitForTimeout(180);
        const issue = await tab.evaluate(el => {
          const css = getComputedStyle(el);
          const active = el.matches('[aria-current="page"],[aria-current="true"],[aria-pressed="true"],[aria-selected="true"]');
          if (css.backgroundColor !== "rgba(0, 0, 0, 0)" || css.backgroundImage !== "none" ||
            (active && (!parseFloat(css.borderBottomWidth) || css.borderBottomColor === "rgba(0, 0, 0, 0)")) ||
            (!active && css.borderBottomColor !== "rgba(0, 0, 0, 0)" && parseFloat(css.borderBottomWidth)))
            return [el.textContent.trim().slice(0,25),css.backgroundColor,css.borderBottomColor,css.borderBottomWidth];
        });
        if (issue) problems.push([path, "hover",issue]);
      }
      console.log(path,"abas verificadas",count);
      await page.mouse.move(0,0);
    }
    if (path === "emails") {
      const selected = page.locator('main nav button[aria-current="true"]');
      const other = page.locator('main nav button[aria-current="false"]').first();
      const background = el => getComputedStyle(el).backgroundColor;
      if (await selected.evaluate(background) === await other.evaluate(background))
        problems.push([path,"Pastas com o mesmo destaque"]);
    }
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 940 });
      await page.waitForTimeout(240);
      if (path === "pipeline") {
        const controls = page.getByRole("region", { name: "Filtros do funil de vendas" });
        const toggle = controls.getByRole("button", { name: /^Filtros/ });
        const advanced = controls.getByRole("group", { name: "Filtros adicionais" });
        await toggle.click();
        await advanced.waitFor();
        const priority = advanced.getByLabel("Filtrar por prioridade");
        await priority.selectOption("alta");
        await toggle.click();
        await advanced.waitFor({ state: "hidden" });
        assert.match(await toggle.innerText(), /1/);
        await controls.getByRole("button", { name: "Limpar filtros" }).click();
        await toggle.click();
        assert.equal(await priority.inputValue(), "all");
        await toggle.click();
        const board = page.locator('[aria-label="Quadro de negociações"]');
        await board.locator("article footer").first().waitFor();
        const aligned = await board.locator("article footer").evaluateAll(footers =>
          footers.every(footer => {
            const name = footer.querySelector("span[title] > span:last-child")?.getBoundingClientRect();
            const date = footer.querySelector("time > span")?.getBoundingClientRect();
            return name?.width && (!date || (Math.abs(name.x - date.x) < 1 && date.top >= name.bottom));
          })
        );
        if (!aligned) problems.push([path, width, "Responsável e data desalinhados"]);
        if (await controls.evaluate(el => el.scrollWidth > el.clientWidth + 1))
          problems.push([path, width, "Barra de filtros fora da área útil"]);
      }
      const result = await page.evaluate(() => {
        const main = document.querySelector(".app-marco main");
        const title = main.querySelector("h1, #inbox-list-title");
        const issues = [];
        for (const el of [document.documentElement, document.body, main, main.firstElementChild]) {
          if (el && el.scrollWidth > el.clientWidth + 2 && !["auto", "scroll"].includes(getComputedStyle(el).overflowX))
            issues.push(el.tagName + " ultrapassa a largura em " + (el.scrollWidth - el.clientWidth));
        }
        if (!title) issues.push("Título ausente");
        if (title && document.documentElement.dataset.letra === "inter" && !/^["']?inter/i.test(getComputedStyle(title).fontFamily))
          issues.push("Fonte incorreta");
        for (const el of main.querySelectorAll(".wp-advisor button,.wp-section-tabs button,.wp-workbar nav a")) {
          if (!el.offsetWidth) continue;
          const css = getComputedStyle(el);
          if (css.color === css.backgroundColor) issues.push("Ação sem contraste");
          if (el.scrollWidth > el.clientWidth + 3) issues.push("Texto de ação cortado");
        }
        return issues;
      });
      if (result.length) problems.push([path, width, result]);
      if (output) await page.screenshot({ path: join(output, path.replace("?section=", "-") + width + ".png") });
    }
    console.log(path, "1440, 390, 320");
  }
  for (const [path, label] of [
    ["servicos","Modelos de contrato"], ["contratos","Modelos de contrato"],
    ["cursos","Editor de cursos"], ["campanhas","Públicos"], ["formularios","Respostas"],
  ]) {
    await page.setViewportSize({width:1440,height:940});
    await page.goto(origin + "/" + path, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("load");
    await page.waitForTimeout(700);
    const button = page.getByRole("button", {name:label,exact:true}).first();
    await button.focus();
    await button.press("Enter");
    await page.waitForFunction(name => Array.from(document.querySelectorAll('main button[aria-pressed="true"], main [aria-current="page"]')).some(el=>el.textContent.trim() === name), label);
    console.log(path, "teclado", label);
  }
  await page.setViewportSize({width:1440,height:940});
  await page.goto(origin+"/tarefas");
  await page.locator('main .wp-section-tabs').first().waitFor();
  await page.waitForTimeout(600);
  await page.getByRole("button",{name:"Lista",exact:true}).first().click();
  await page.locator('main button[role="checkbox"] + button').first().click();
  const clock = page.getByRole("timer");
  await clock.waitFor();
  for (const width of [1440,390,320]) {
    await page.setViewportSize({width,height:940});
    await page.waitForTimeout(300);
    const section = page.locator('section[aria-label="Cronômetro da tarefa"]');
    await section.scrollIntoViewIfNeeded();
    const box = await section.boundingBox();
    const org = await page.locator('section[aria-label="Organização da tarefa"]').boundingBox();
    if (!box || !org || Math.abs(box.x-org.x)>2 || box.y+box.height>org.y+1 || box.width>width || (width>1000 && box.width>width*0.4))
      problems.push(["Cronômetro",width,box,org]);
    if (output) await page.screenshot({path:join(output,"cronometro"+width+".png")});
    await section.locator("summary").click();
    await section.locator("ol").waitFor();
    await section.locator("summary").click();
    console.log("Cronômetro",width,box?.width,box?.height);
  }
  assert.deepEqual(problems, []);
} finally {
  if (problems.length) console.error(JSON.stringify(problems));
  await browser.close();
}
