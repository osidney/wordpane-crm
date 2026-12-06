import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";

const base = "http://127.0.0.1:3220";
const stamp = Date.now();
const [name, account, project, delivery, draft, contract, request] = [
  "Contato agência", "Estúdio Ipê", "Identidade visual", "Manual da marca", "Rascunho interno",
  "Comunicação mensal", "Atualização do site",
].map(title => title+" · QA "+stamp);
const contact = "qa-agency-"+stamp;
const email = "agency-"+stamp+"@example.test";
const fixtureSql = query => execFileSync("docker",[
  "exec","wordpane-crm-local-postgres-1","psql","-qAt","-v","ON_ERROR_STOP=1","-U","postgres","-d","wordpane","-c",query,
],{encoding:"utf8"}).trim();
const quote = value => "'"+String(value).replaceAll("'","''")+"'";
const browser = await chromium.launch(process.env.LOCAL_TEST_CHROME ? { executablePath: process.env.LOCAL_TEST_CHROME } : {});

try {
  const admin = await browser.newContext({viewport:{width:1440,height:950}});
  const login = await admin.request.post(base+"/api/auth/sign-in/email",{
    headers:{origin:base},data:{email:process.env.LOCAL_ADMIN_EMAIL,password:process.env.LOCAL_ADMIN_PASSWORD},
  });
  assert.equal(login.status(),200);
  const org = fixtureSql("select id from organization limit 1");
  assert.ok(org);
  fixtureSql(`insert into contact(id,organization_id,wa_identity,name)
    values(${quote(contact)},${quote(org)},${quote(contact)},${quote(name)})`);
  const token = randomBytes(32).toString("base64url");
  const digest = createHash("sha256").update(token).digest("hex");
  fixtureSql(`insert into settings_module(organization_id,module)
    values(${quote(org)},'customer_portal'),(${quote(org)},'tasks') on conflict do nothing;
    with enrolled as (
      insert into customer_portal_member(organization_id,contact_id,email,role)
      values(${quote(org)},${quote(contact)},${quote(email)},'support') returning id
    )
    insert into customer_portal_session(organization_id,member_id,digest,expires_at)
    select ${quote(org)},id,${quote(digest)},now()+interval '1 hour' from enrolled`);
  const team = await admin.newPage();
  team.setDefaultTimeout(20000);
  await team.goto(base+"/settings/modules/agency");
  await team.getByRole("heading",{name:"Agências",exact:true}).waitFor();
  const activate = team.getByRole("button",{name:"Ativar módulo",exact:true});
  if (await activate.isVisible()) await activate.click();
  await team.getByRole("link",{name:/Acessar Agências/}).click();
  const newAccount = team.getByText("Nova conta",{exact:true});
  if (await newAccount.locator("..").getAttribute("open") === null) await newAccount.click();
  await team.getByLabel("Nome da conta",{exact:true}).fill(account);
  await team.getByRole("button",{name:"Criar conta",exact:true}).click();
  await team.getByRole("link",{name:new RegExp(account)}).click();
  await team.waitForURL(url => url.searchParams.has("conta"));
  const accountUrl = team.url();
  await team.getByLabel("Buscar contato",{exact:true}).fill(name);
  await team.getByRole("button",{name:"Buscar",exact:true}).click();
  await team.waitForURL(url => url.searchParams.has("busca"));
  await team.getByRole("combobox",{name:"Contato do CRM",exact:true}).selectOption(contact);
  await team.getByRole("combobox",{name:"Papel na conta",exact:true}).selectOption("approval");
  await team.getByRole("button",{name:"Salvar vínculo",exact:true}).click();
  await team.getByRole("link",{name,exact:true}).waitFor();
  await team.getByLabel("Nome do projeto",{exact:true}).fill(project);
  await team.getByRole("button",{name:"Criar projeto",exact:true}).click();
  await team.getByRole("heading",{name:project,exact:true}).waitFor();
  await team.getByText("Atualizar projeto",{exact:true}).click();
  await team.getByRole("combobox",{name:"Visibilidade",exact:true}).selectOption("yes");
  await team.getByRole("button",{name:"Salvar projeto",exact:true}).click();
  await team.getByText("Compartilhado no portal",{exact:true}).waitFor();
  for (const title of [delivery,draft]) {
    const newDelivery = team.getByText("Nova entrega",{exact:true});
    if (await newDelivery.locator("..").getAttribute("open") === null) await newDelivery.click();
    await team.getByLabel("Nome da entrega",{exact:true}).fill(title);
    await team.getByRole("button",{name:"Salvar entrega",exact:true}).click();
    await team.getByText(title,{exact:true}).waitFor();
  }
  const target = team.getByText(delivery,{exact:true}).locator("xpath=ancestor::li");
  await target.getByRole("button",{name:"Pedir aprovação",exact:true}).click();
  await target.getByText("Em aprovação",{exact:true}).waitFor();
  await team.getByLabel("Nome do contrato",{exact:true}).fill(contract);
  await team.getByLabel("Início do contrato",{exact:true}).fill("2026-01-01");
  await team.getByRole("button",{name:"Registrar contrato",exact:true}).click();
  await team.getByText(contract,{exact:true}).waitFor();

  const client = await browser.newContext({viewport:{width:390,height:844}});
  await client.addCookies([{name:"wordpane_customer_portal",value:token,domain:"127.0.0.1",path:"/portal",httpOnly:true}]);
  const portal = await client.newPage();
  await portal.goto(base+"/portal?guia=agency");
  await portal.getByRole("heading",{name:project,exact:true}).waitFor();
  assert.equal(await portal.getByText(draft,{exact:true}).count(),0);
  assert.equal(await portal.getByText(contract,{exact:true}).count(),0);
  await portal.getByRole("button",{name:"Registrar decisão",exact:true}).click();
  await portal.getByText("Aprovada",{exact:true}).waitFor();

  await portal.goto(base+"/portal?guia=solicitacoes&solicitacao=nova");
  await portal.getByLabel("Assunto",{exact:true}).fill(request);
  await portal.getByLabel("Como podemos ajudar?",{exact:true}).fill("Trocar a imagem da página inicial.");
  await portal.getByRole("button",{name:"Enviar solicitação",exact:true}).click();
  await portal.getByRole("heading",{name:request,exact:true}).waitFor();
  await team.goto(accountUrl);
  const received = team.getByRole("link",{name:request,exact:true}).locator("xpath=ancestor::li");
  await received.getByRole("button",{name:"Criar tarefa",exact:true}).click();
  await received.getByRole("link",{name:"Abrir tarefa",exact:true}).waitFor();
  console.log("Agências verificado em 3220: contas, contatos, projetos, rascunhos privados, aprovação, contrato e tarefa.");
} finally {
  await browser.close();
}
