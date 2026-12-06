import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const base = "http://127.0.0.1:3220";
const out = process.env.LOCAL_VERTICAL_OUTPUT;
const modules = [["agency","Agências","agencias"],["aesthetics","Estéticas","esteticas"],
  ["barber","Barbearias","barbearias"],["petshop","Pet shops","petshops"],["clinic","Clínicas","clinicas"]];
const literal = value => "'" + String(value).replaceAll("'","''") + "'";
const sql = query => execFileSync("docker",["exec","wordpane-crm-local-postgres-1","psql","-qAt","-v","ON_ERROR_STOP=1","-U","postgres","-d","wordpane","-c",query],{encoding:"utf8"}).trim();
const family = Date.now();
if(out) mkdirSync(out,{recursive:true});
const browser = await chromium.launch(process.env.LOCAL_TEST_CHROME?{executablePath:process.env.LOCAL_TEST_CHROME}:{});
try {
  const ctx=await browser.newContext({viewport:{width:1440,height:920}});
  const health=await (await ctx.request.get(base+"/api/health")).json();
  assert.equal(health.version,"2.12.1-br.81");
  const login=await ctx.request.post(base+"/api/auth/sign-in/email",{headers:{origin:base},
    data:{email:process.env.LOCAL_ADMIN_EMAIL,password:process.env.LOCAL_ADMIN_PASSWORD}});
  assert.equal(login.status(),200);
  const page=await ctx.newPage();
  await page.goto(base+"/recorrencias?aba=assinaturas");
  const subscriptions=page.getByRole("region",{name:"Assinaturas",exact:true});
  await subscriptions.waitFor();
  const filters=page.getByRole("group",{name:"Situação da assinatura"});
  await filters.getByRole("button",{name:/Sem recorrência ativa/}).waitFor();
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({width,height:920});
    const layout=await filters.evaluate(element=>{
      const top=element.getBoundingClientRect().top;
      const first=element.firstElementChild.getBoundingClientRect();
      const last=element.lastElementChild.getBoundingClientRect();
      const box=element.getBoundingClientRect();
      return {gap:first.top-top,fits:first.left>=box.left&&last.right<=box.right};
    });
    assert.ok(layout.gap>=8, "Espaço acima dos filtros em "+width+" px");
    assert.ok(layout.fits, "Filtros cabem no card em "+width+" px");
    if(out) await subscriptions.screenshot({path:out+"/assinaturas-"+width+".png"});
  }
  console.log("Filtros de Assinaturas com respiro e sem corte em 1440, 390 e 320 px.");
  await page.setViewportSize({width:1440,height:920});
  for(const [id,name,slug] of modules){
    assert.equal((await page.goto(base+"/settings/modules/"+id)).status(),200);
    await page.getByRole("heading",{name,exact:true}).waitFor();
    const activate=page.getByRole("button",{name:"Ativar módulo",exact:true});
    if(await activate.isVisible()) await activate.click();
    await page.getByRole("link",{name:"Acessar "+name,exact:true}).click();
    await page.waitForURL(url=>url.pathname==="/"+slug);
    await page.getByRole("heading",{name,exact:true}).waitFor();
  }
  const org=sql("select id from organization order by created_at limit 1");
  const contact="vertical-local-"+family,customer="Cliente de demonstração "+family;
  sql(`insert into contact(id,organization_id,wa_identity,name) values(${literal(contact)},${literal(org)},${literal(contact)},${literal(customer)})`);
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo"}).format(new Date(Date.now()+86400000));
  for(const [id, label, slug, personLabel] of [["barber","Corte","barbearias","Barbeiro"],["clinic","Consulta","clinicas","Profissional"]]) {
    await page.goto(base+"/"+slug+"?guia=cadastros");
    const practitioner=personLabel+" de demonstração "+family, service=label+" de demonstração "+family;
    await page.getByLabel("Nome do profissional",{exact:true}).fill(practitioner);
    await page.getByLabel("Sáb",{exact:true}).check();
    await page.getByLabel("Dom",{exact:true}).check();
    await page.getByRole("button",{name:"Cadastrar profissional",exact:true}).click();
    await page.getByText(practitioner,{exact:true}).waitFor();
    await page.getByLabel(id==="clinic"?"Nome da consulta":"Nome do serviço",{exact:true}).fill(service);
    await page.getByLabel("Valor (R$)",{exact:true}).fill("50.00");
    await page.getByRole("button",{name:id==="clinic"?"Cadastrar tipo de consulta":"Cadastrar serviço",exact:true}).click();
    await page.getByText(service,{exact:true}).waitFor();
    await page.goto(base+"/"+slug+"?contato="+contact);
    await page.getByRole("combobox",{name:personLabel,exact:true}).selectOption({label:practitioner});
    const picker=page.getByRole("combobox",{name:id==="clinic"?"Tipo de consulta":"Serviço",exact:true});
    const opt=await picker.locator("option").filter({hasText:service}).getAttribute("value");
    assert.ok(opt);
    await picker.selectOption(opt);
    await page.getByLabel("Data",{exact:true}).fill(today);
    await page.getByLabel("Horário",{exact:true}).fill(id==="barber"?"10:00":"10:45");
    await page.getByRole("button",{name:"Confirmar agendamento",exact:true}).click();
    await page.getByRole("link",{name:new RegExp(service)}).waitFor();
    await page.goto(base+"/agenda?vista=dia&data="+today+"&tipo="+id);
    await page.getByText(service,{exact:true}).first().waitFor();
    assert.equal(sql(`select count(*) from vertical_appointment where organization_id=${literal(org)} and module=${literal(id)} and contact_id=${literal(contact)}`),"1");
    await page.goto(base+"/"+slug+"?contato="+contact);
    if(out) await page.screenshot({path:out+"/"+slug+".png",fullPage:true});
  }
  const pet="Amora · demonstração "+family;
  const grooming="Banho · demonstração "+family;
  await page.goto(base+"/petshops?guia=pets&tutor="+contact);
  await page.getByLabel("Nome do pet",{exact:true}).fill(pet);
  await page.getByLabel("Espécie",{exact:true}).fill("Cão");
  await page.getByRole("button",{name:"Cadastrar pet",exact:true}).click();
  await page.getByRole("link",{name:new RegExp(pet)}).waitFor();
  await page.goto(base+"/petshops?guia=servicos");
  const newService=page.getByRole("heading",{name:"Novo serviço",exact:true}).locator("..");
  await newService.getByLabel("Nome do serviço",{exact:true}).fill(grooming);
  await newService.getByLabel("Valor do serviço (R$)",{exact:true}).fill("95,00");
  await newService.getByRole("button",{name:"Criar serviço",exact:true}).click();
  await page.getByText(grooming,{exact:true}).waitFor();
  await page.goto(base+"/petshops?guia=reservas&tutor="+contact);
  const petField=page.getByRole("combobox",{name:"Pet",exact:true});
  const serviceField=page.getByRole("combobox",{name:"Serviço",exact:true});
  await petField.selectOption(await petField.locator("option").filter({hasText:pet}).getAttribute("value"));
  await serviceField.selectOption(await serviceField.locator("option").filter({hasText:grooming}).getAttribute("value"));
  await page.getByLabel("Data de entrada",{exact:true}).fill(today);
  await page.getByLabel("Horário de entrada",{exact:true}).fill("11:30");
  await page.getByRole("button",{name:"Agendar atendimento",exact:true}).click();
  await page.getByRole("link",{name:new RegExp(grooming)}).waitFor();
  if(out) await page.screenshot({path:out+"/petshops.png",fullPage:true});
  await page.goto(base+"/agenda?vista=dia&data="+today+"&tipo=petshop");
  await page.getByText(grooming,{exact:false}).first().waitFor();
  console.log("Cinco módulos disponíveis, reservas na Agenda de Barbearias, Clínicas e Pet shops, e Assinaturas responsivas na porta 3220.");
} finally{
  await browser.close();
}
