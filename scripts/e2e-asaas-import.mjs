// Fluxo autenticado contra o simulador local. O navegador intercepta a confirmação.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { join } from "node:path";
const base = "http://127.0.0.1:3220";
const api = "/api/asaas/assinaturas/importar";
const { LOCAL_ADMIN_EMAIL: email, LOCAL_ADMIN_PASSWORD: password, QA_OUTPUT } = process.env;
assert.ok(email && password, "Carregue as credenciais do administrador de teste local.");

const companies = ["Ateliê Aurora", "Clínica Horizonte", "Studio Maré", "Escola Ipê", "Ateliê Aurora"];
const services = ["Gestão de tráfego", "Hospedagem de site", "Plano profissional", "Suporte e manutenção", "E-mail corporativo"];
const items = Array.from({ length: 19 }, (_, i) => {
  const name = companies[i] || "Empresa de teste " + (i + 1);
  const customer = i === 4 ? 0 : i;
  const match = i === 2 || i === 17 ? "missing" : i === 1 ? "payer" : "document";
  return {
    id: "sub_demo" + i, customer: "cus_demo" + customer, name,
    description: services[i % 5], value: [650, 149.9, 229, 1200, 89.9][i % 5],
    status: "ACTIVE", cycle: i === 3 ? "YEARLY" : "MONTHLY",
    nextDueDate: "2027-01-" + String(i + 8).padStart(2, "0"),
    linked: i === 3, match,
    contact: match === "missing" ? null : { id: "cliente" + customer, name },
  };
});
const preview = { environment: "production", simulated:true, canLinkContacts:true, hasMore:false, nextOffset:19, items };
const browser = await chromium.launch({ channel: process.env.QA_BROWSER || "chrome", headless:true });
try {
  const page = await browser.newPage({locale:"pt-BR", serviceWorkers:"block", viewport:{width:1450,height:990}});
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.name));
  const auth = await page.request.post(base + "/api/auth/sign-in/email", {headers:{origin:base},data:{email,password}});
  assert.equal(auth.status(), 200);
  const response = await page.request.get(base + api + "?offset=0");
  assert.equal(response.status(), 200);
  assert.equal((await response.json()).simulated,true);
  const invalid = await page.request.post(base + api, {headers:{origin:base},data:{environment:"production",items:[]}});
  assert.equal(invalid.status(),422);
  let intercepted = 0;
  let failNext = false;
  await page.context().routeWebSocket(/.*/, ws => ws.close());
  await page.route("**/*", route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== base) return route.abort();
    if (url.pathname === api) {
      const params = url.searchParams;
      if (req.method() === "POST") {
        const body = req.postDataJSON();
        intercepted++;
        assert.equal(body.items.length,18);
        assert.equal(body.items.find(row=>row.id==="sub_demo2").contactId,"manual");
        assert.equal(body.items.find(row=>row.id==="sub_demo17").contactId,null);
        assert.ok(!body.items.some(row=>row.id==="sub_demo3"));
        return route.fulfill({json:{batchId:"demo",created:body.items.map(row=>row.id),existing:[],failed:[]}});
      }
      if (params.has("history")) return route.fulfill({json:{history:[{
        id:"demo",createdAt:"2026-12-18T14:05:00Z",actor:"Operador de teste",created:18,existing:0,failed:0,
      }]}});
      if (params.has("search")) return route.fulfill({json:{contacts:[{id:"manual",name:"Maré Design"}]}});
      if (params.has("invoiceNumber")) return route.fulfill({json:{...preview,items:[{...items[0],invoiceNumber:"81090"}]}});
      if (failNext) {
        failNext = false;
        return route.fulfill({status:502,json:{error:{message:"Falha simulada na leitura."}}});
      }
      return route.fulfill({json:preview});
    }
    if (!["GET","HEAD","OPTIONS"].includes(req.method())) return route.fulfill({status:204});
    return route.continue();
  });
  const button = name => page.getByRole("button",{name,exact:typeof name==="string"}).first();
  const checkLayout = async file => {
    await page.evaluate(()=>document.fonts.ready);
    if (await button("Fechar aviso").isVisible()) await button("Fechar aviso").click();
    await page.waitForTimeout(180);
    const dimensions = await page.evaluate(()=>({
      width:innerWidth,scroll:document.documentElement.scrollWidth,
      clipped:[...document.querySelectorAll('section[aria-label="Importar assinaturas do Asaas"] button')]
        .filter(el=>el.getBoundingClientRect().right>innerWidth+1).length,
    }));
    assert.ok(dimensions.scroll<=dimensions.width+1 && !dimensions.clipped, JSON.stringify(dimensions));
    if (QA_OUTPUT) await page.locator('section[aria-label="Importar assinaturas do Asaas"]').screenshot({path:join(QA_OUTPUT,file+".png")});
  };
  for (const width of [1450,390]) {
    await page.setViewportSize({width,height:width===390?844:990});
    await page.goto(base+"/recorrencias?aba=assinaturas",{waitUntil:"domcontentloaded"});
    await page.getByText("Receita mensal (MRR)",{exact:true}).waitFor({state:"attached"});
    const dismiss = button("Fechar aviso");
    if (await dismiss.isVisible()) await dismiss.click();
    failNext = true;
    await button("Importar do Asaas").click();
    await page.getByText("Falha simulada na leitura.").waitFor();
    await button("Tentar novamente").click();
    await page.getByText("19 assinaturas consultadas").waitFor();
    await checkLayout("assinaturas-"+width);
    const search = page.getByRole("searchbox",{name:/Buscar por cliente/});
    await search.fill("81090");
    await button("Buscar fatura no Asaas").click();
    await page.getByText(/Resultado da consulta da fatura/).waitFor();
    await button(/Detalhes de Ateliê Aurora/).click();
    await page.getByText("Número da fatura",{exact:true}).waitFor();
    await search.fill("");
    await button(/Revisar contato de Studio/).click();
    await page.getByPlaceholder("Buscar por nome ou telefone").fill("Maré");
    await button(/Maré Design/).click();
    await button(/^Revisar contato 1$/).click();
    await button("Acompanhar 1 sem contato").click();
    await button("Conferir seleção").click();
    await button("Confirmar 18 vínculos").waitFor();
    await checkLayout("conferir-"+width);
    await button("Confirmar 18 vínculos").click();
    await page.getByText("18 assinaturas importadas").waitFor();
    await page.getByText("Histórico de importações").click();
    await page.getByText("Operador de teste").waitFor();
    await checkLayout("resultado-"+width);
    await button("Ver no Financeiro").click();
    await button("Importar do Asaas").waitFor();
    console.log("OK",width,"px | erro e recuperação, busca, vínculo, revisão, relatório e histórico");
  }
  assert.equal(intercepted,2);
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
