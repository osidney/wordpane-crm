// Apenas para o seed local com um único integrante.
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
const docker = (...args) =>
  execFileSync("docker", ["exec", ...args], { encoding: "utf8" }).trim();
const sql = (q) =>
  docker(
    "wordpane-crm-local-postgres-1",
    "psql",
    "-U",
    "postgres",
    "wordpane",
    "-Atc",
    q,
  );
if (
  docker("wordpane-crm-local-app-1", "printenv", "WORDPANE_LOCAL_SIMULATOR") !==
    "1" ||
  sql("select count(*) from member") !== "1"
)
  throw Error("Use apenas a demonstração local");
const out = process.env.MANAGEMENT_DIR || "/tmp/gestao";
mkdirSync(out, { recursive: true });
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
  const go=async(path)=>{
    await page.goto(site+path,{waitUntil:"domcontentloaded",timeout:35000});
    await page.waitForTimeout(850);
  };
  const button=name=>page.getByRole("button",{name,exact:true});
  async function tab(value,label){
    const select=page.locator('select[aria-label="Área de gestão"]');
    if(await select.isVisible())await select.selectOption(value);
    else await page.getByRole("navigation",{name:"Área de gestão"}).getByRole("button",{name:label,exact:true}).click();
  }
  const shot=async(name)=>{
    await page.waitForTimeout(180);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),name);
    await page.screenshot({path:out+"/"+name+".png"});
  };
  const paused=()=>sql("select count(*) from management_space where not paused") ==="0" && sql("select count(*) from management_policy")==="0";
  assert(paused());
  await go("/agent");
  await page.locator('a[href="/agent/gestao"]').first().click();
  await button("Simular diagnóstico").first().waitFor();
  const count=()=>sql("select count(*) from management_log");
  const before=count();
  await button("Simular diagnóstico").first().click();
  await page.getByText("Simulação concluída sem alterar registros.").first().waitFor();
  assert.equal(count(),before);
  assert(paused());
  await button("Executar diagnóstico").first().click();
  await page.getByText("Diagnóstico atualizado.").first().waitFor();
  const n=Number(sql("select count(*) from management_item where status='open'"));
  assert(n>0);
  console.log(n,"recomendações");
  for(const width of [1280,390,320]){
    await page.setViewportSize({width,height:width===1280?930:820});
    await tab("overview","Visão geral");
    await shot("painel-"+width);
    await tab("policies","Gestores");
    await shot("gestores-"+width);
    await button("Configurar Direção executiva").click();
    await page.locator("#manager-policy").waitFor();
    await shot("configurar-"+width);
    await button("Cancelar").click();
    await tab("queue","Recomendações");
    await shot("fila-"+width);
    await tab("history","Histórico");
    await shot("historico-"+width);
    console.log("ok",width);
  }
  await go("/meu-dia");
  const day=page.locator('details:has(a[href="/agent/gestao"])').first();
  await day.locator("summary").click();
  await day.locator('a[href="/agent/gestao"]').waitFor();
  await shot("dia-320");
  assert(paused());
  assert.equal(sql("select count(*) from management_log where executed"),"0");
  assert.deepEqual(errors,[]);
  console.log("Meu dia OK, gestão pausada, nenhuma ação executada");
}finally{await browser.close()}
