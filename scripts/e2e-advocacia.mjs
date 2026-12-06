import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const base="http://127.0.0.1:3220";
const out=process.env.LOCAL_LEGAL_OUTPUT;
const quote=value=>"'"+String(value).replaceAll("'","''")+"'";
const sql=query=>execFileSync("docker",["exec","wordpane-crm-local-postgres-1","psql","-qAt","-v","ON_ERROR_STOP=1","-U","postgres","-d","wordpane","-c",query],{encoding:"utf8"}).trim();
const stamp=Date.now();
const contact="qa-legal-"+stamp, customer="Cliente jurídico de demonstração "+stamp;
const other="qa-legal-other-"+stamp;
const title="Atendimento de demonstração "+stamp;
const date=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo"}).format(new Date(Date.now()+86400000));

const browser=await chromium.launch(process.env.LOCAL_TEST_CHROME ? {executablePath:process.env.LOCAL_TEST_CHROME}:{});
try {
  if(out) mkdirSync(out,{recursive:true});
  const ctx=await browser.newContext({viewport:{width:1440,height:960}});
  const health=await (await ctx.request.get(base+"/api/health")).json();
  assert.equal(health.version,"2.12.1-br.82");
  const login=await ctx.request.post(base+"/api/auth/sign-in/email",{
    headers:{origin:base},data:{email:process.env.LOCAL_ADMIN_EMAIL,password:process.env.LOCAL_ADMIN_PASSWORD},
  });
  assert.equal(login.status(),200);
  const page=await ctx.newPage();
  page.setDefaultTimeout(15000);
  const org=sql("select id from organization order by created_at limit 1");
  sql(`insert into settings_module(organization_id,module) values(${quote(org)},'customer_portal'),(${quote(org)},'tasks') on conflict do nothing;
    insert into contact(id,organization_id,wa_identity,name) values(${quote(contact)},${quote(org)},${quote(contact)},${quote(customer)}),
    (${quote(other)},${quote(org)},${quote(other)},'Outro cliente fictício')`);

  await page.goto(base+"/settings/modules");
  assert.equal(await page.getByText("Negócios",{exact:true}).count(),7);
  await page.goto(base+"/settings/modules/legal");
  await page.getByRole("heading",{name:"Advocacia",exact:true}).waitFor();
  const activate=page.getByRole("button",{name:"Ativar módulo",exact:true});
  if(await activate.isVisible()) await activate.click();
  await page.getByRole("link",{name:"Acessar Advocacia",exact:true}).click();
  await page.waitForURL(url=>url.pathname==="/advocacia");
  const intake=page.getByRole("link",{name:"Novo atendimento",exact:true});
  await intake.waitFor();
  assert.match(await intake.evaluate(link=>getComputedStyle(link).backgroundColor),/rgba\(0, 0, 0, 0\)/);
  await intake.click();
  await page.waitForURL(url=>url.searchParams.get("guia")==="triagem");
  await page.locator('select[name="contact"]').selectOption(contact);
  await page.getByLabel("Título interno",{exact:true}).fill(title);
  await page.getByLabel("Área jurídica",{exact:true}).fill("Contratos");
  await page.getByLabel("Relato inicial",{exact:true}).fill("Relato privado de teste");
  await page.getByRole("button",{name:"Criar atendimento",exact:true}).click();
  await page.waitForURL(url=>url.searchParams.has("caso"));
  const id=new URL(page.url()).searchParams.get("caso");
  await page.getByText("Revisei as partes e os possíveis conflitos.",{exact:true}).click();
  await page.getByRole("button",{name:"Confirmar revisão",exact:true}).click();
  await page.getByText(/Revisão confirmada/).waitFor();
  await page.locator('select[name="stage"]').selectOption("active");
  await page.getByRole("button",{name:"Salvar ficha",exact:true}).click();
  await page.getByText(/Contratos · Outro · Caso ativo/).waitFor();

  await page.getByLabel("Data e hora",{exact:true}).fill(date+"T15:00");
  await page.getByLabel("Descrição do compromisso",{exact:true}).fill("Consulta de demonstração");
  await page.getByRole("button",{name:"Registrar compromisso",exact:true}).click();
  await page.getByText("Editar situação e visibilidade",{exact:true}).click();
  await page.locator('select[name="state"]').selectOption("confirmed");
  await page.getByText("Mostrar no portal quando confirmado",{exact:true}).click();
  await page.getByRole("button",{name:"Salvar compromisso",exact:true}).click();
  await page.getByRole("button",{name:"Criar lembrete em Tarefas",exact:true}).click();
  await page.getByText("Lembrete criado em Tarefas",{exact:true}).first().waitFor();

  await page.getByLabel(/Arquivo · até/).setInputFiles({name:"interno.txt",mimeType:"text/plain",buffer:Buffer.from("Arquivo jurídico de demonstração")});
  await page.getByRole("button",{name:"Anexar arquivo",exact:true}).click();
  await page.getByRole("link",{name:"interno.txt",exact:true}).waitFor();
  const fileId=(await page.getByRole("link",{name:"interno.txt",exact:true}).getAttribute("href")).split("/").at(-1);
  await page.getByRole("button",{name:"Publicar no portal",exact:true}).click();
  await page.getByRole("button",{name:"Retirar do portal",exact:true}).waitFor();
  await page.getByLabel("Atualização",{exact:true}).fill("Consulta agendada pela equipe.");
  await page.getByText("Mostrar esta atualização ao cliente",{exact:true}).click();
  await page.getByRole("button",{name:"Registrar atualização",exact:true}).click();
  await page.getByText("Consulta agendada pela equipe.",{exact:true}).waitFor();
  await page.getByLabel("Nome do caso para o cliente",{exact:true}).fill("Consulta contratual");
  await page.getByText("Mostrar caso no portal",{exact:true}).click();
  await page.getByRole("button",{name:"Salvar acesso ao portal",exact:true}).click();
  await page.getByRole("heading",{name:"Portal do cliente",exact:true}).locator("..").getByRole("status").waitFor();

  for(const person of [contact,other]) {
    const token=randomBytes(32).toString("base64url");
    const hash=createHash("sha256").update(token).digest("hex");
    sql(`with enrolled as (
      insert into customer_portal_member(organization_id,contact_id,email,role) values(${quote(org)},${quote(person)},${quote(person+"@example.test")},'support') returning id
    ) insert into customer_portal_session(organization_id,member_id,digest,expires_at)
    select ${quote(org)},id,${quote(hash)},now()+interval '1 hour' from enrolled`);
    const client=await browser.newContext({viewport:{width:390,height:844}});
    await client.addCookies([{name:"wordpane_customer_portal",value:token,domain:"127.0.0.1",path:"/portal",httpOnly:true}]);
    const portal=await client.newPage();
    const response=await portal.goto(base+"/portal?guia=legal&caso="+id);
    if(person===other) {
      assert.equal(response.status(),404);
      assert.equal((await client.request.get(base+"/portal/advocacia/documentos/"+fileId)).status(),404);
    } else {
      await portal.getByRole("link",{name:/Consulta contratual/}).waitFor();
      await portal.getByText("Consulta agendada pela equipe.",{exact:true}).waitFor();
      assert.equal(await portal.getByText("Relato privado de teste",{exact:true}).count(),0);
      assert.equal((await client.request.get(base+"/portal/advocacia/documentos/"+fileId)).status(),200);
      await portal.getByLabel(/Arquivo · até/).setInputFiles({name:"cliente.txt",mimeType:"text/plain",buffer:Buffer.from("Anexo do cliente")});
      await portal.getByRole("button",{name:"Enviar documento",exact:true}).click();
      await portal.getByRole("link",{name:"cliente.txt",exact:true}).waitFor();
      if(out) await portal.screenshot({path:out+"/portal-advocacia.png",fullPage:true});
    }
    await client.close();
  }
  await page.goto(base+"/agenda?vista=dia&data="+date+"&tipo=legal");
  await page.getByText("Consulta jurídica",{exact:true}).first().waitFor();
  await page.goto(base+"/meu-dia?dias=7");
  const reminder=page.locator('a[href="/advocacia?caso='+id+'"]').first();
  await reminder.waitFor();
  assert.match(await reminder.innerText(),/Consulta jurídica/);
  await page.goto(base+"/advocacia?caso="+id);
  await page.getByRole("link",{name:"cliente.txt",exact:true}).waitFor();
  if(out) await page.screenshot({path:out+"/advocacia.png",fullPage:true});
  for(const slug of ["agencias","esteticas","barbearias","petshops","clinicas","academias","advocacia"]){
    await page.goto(base+"/"+slug);
    await page.getByRole("main").getByText("Negócios",{exact:true}).first().waitFor();
  }
  console.log("Advocacia e etiqueta Negócios: triagem, consulta, Agenda, tarefas, upload e download, portal e isolamento confirmados na porta 3220.");
} finally { await browser.close(); }
