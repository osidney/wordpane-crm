// Apenas leitura no simulador. Opcionalmente aponta para a réplica com os dez módulos.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";

const replica = process.env.CRM_TEST_REPLICA;
if (replica) assert.match(replica, /^wpneg-[a-z0-9]+$/);
const container = (replica || "wordpane-crm-local") + "-app-1";
const origin = replica ? "http://127.0.0.1:3238" : "http://127.0.0.1:3220";
const output = process.env.VISUAL_DIR;
const modules = ["academias", "advocacia", "agencias", "agro", "barbearias",
  "cardapios", "clinicas", "esteticas", "petshops", "projetos"];
assert.equal(execFileSync("docker", ["exec",container,"printenv","WORDPANE_LOCAL_SIMULATOR"],
  {encoding:"utf8"}).trim(),"1");
assert.ok(process.env.LOCAL_ADMIN_EMAIL && process.env.LOCAL_ADMIN_PASSWORD);
if (output) await mkdir(output,{recursive:true});
const browser = await chromium.launch({channel:"chrome"});
const ctx = await browser.newContext({serviceWorkers:"block",reducedMotion:"reduce"});
const errors = [];
let visited = 0;
try {
  await ctx.route("**/*",route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
  const health = await (await ctx.request.get(origin+"/api/health")).json();
  console.log("Versão",health.version);
  assert.equal(health.ok,true);
  const login = await ctx.request.post(origin+"/api/auth/sign-in/email", {
    headers:{origin},data:{email:process.env.LOCAL_ADMIN_EMAIL,password:process.env.LOCAL_ADMIN_PASSWORD}
  });
  assert.equal(login.status(),200);
  const page=await ctx.newPage();
  const workspace = page.locator("[data-business-workspace]").first();
  page.on("pageerror",e=>errors.push(new URL(page.url()).pathname+" "+e.message.slice(0,100)));
  page.setDefaultTimeout(8000);
  const size = width=>page.setViewportSize({width,height:940});
  const check = async (url, label, widths) => {
    const response = await page.goto(origin+url,{waitUntil:"domcontentloaded",timeout:30000});
    assert.equal(response.status(),200,url);
    assert.equal(new URL(page.url()).pathname, url.split("?")[0],url);
    await workspace.locator("h1").waitFor();
    await page.waitForTimeout(130);
    visited++;
    assert.equal(await workspace.locator("[data-business-home]").count(),Number(multiple && !url.startsWith("/negocios")),url);
    for (const width of widths) {
      await size(width);
      await page.waitForTimeout(100);
      const overflow = await workspace.evaluate(el=>el.parentElement.scrollWidth-el.parentElement.clientWidth);
      if (overflow>1) errors.push(url+" em "+width+"px excede "+overflow+"px");
      if(output && label && (width===1440 || width===390)) {
        await page.screenshot({path:join(output,label+"-"+width+".png")});
      }
    }
  };
  await size(1440);
  const hub = await page.goto(origin+"/negocios",{waitUntil:"domcontentloaded"});
  if(hub.status()===404) throw new Error("Ative ao menos um módulo de negócio no simulador");
  const landing = new URL(page.url()).pathname;
  const multiple = landing==="/negocios";
  const active = multiple ? await workspace.locator("aside li a:first-child").evaluateAll(links=>
    links.map(a=>new URL(a.href).pathname.slice(1))) : [landing.slice(1)];
  assert.ok(active.length>0);
  assert.equal(new Set(active).size,active.length);
  assert.ok(active.every(item=>modules.includes(item)));
  if(replica) assert.equal(active.length,modules.length);
  if(multiple){
    assert.ok(active.length>=2);
    await check("/negocios","negocios",[1440,1024,810,390,320]);
    if(await workspace.locator('a[href*="guia=clientes"]').count()){
      await check("/negocios?guia=clientes","clientes",[1440,390,320]);
    }
  }
  for(const slug of active) {
    await check("/"+slug,slug,[1440,1024,810,390,320]);
    const routes = await workspace.locator("nav.wp-tabs a, [data-business-summary] a").evaluateAll(links=>
      [...new Set(links.map(link=>new URL(link.href)).filter(u=>u.pathname===location.pathname)
        .map(u=>u.pathname+u.search))]);
    for(const path of routes){
      if(path!=="/"+slug) await check(path,null,[1280,320]);
    }
    console.log(slug,"·",routes.length,"destinos de abas e indicadores conferidos");
  }
  console.log(visited,"telas conferidas em",active.length,active.length===1 ? "módulo" : "módulos");
  assert.deepEqual(errors,[]);
} finally {
  await ctx.request.post(origin+"/api/auth/sign-out",{headers:{origin}}).catch(()=>{});
  await browser.close();
}
