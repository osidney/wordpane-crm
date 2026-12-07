import assert from "node:assert/strict";
import { createHash,randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync,readFileSync } from "node:fs";
import { chromium } from "playwright";

const base="http://127.0.0.1:3220";
const output=process.env.LOCAL_GYM_OUTPUT;
const { version }=JSON.parse(readFileSync(new URL("../package.json",import.meta.url),"utf8"));
const stamp=Date.now();
const member="qa-gym-member-"+stamp, guest="qa-gym-guest-"+stamp;
const name="Aluna demonstração "+stamp, guestName="Visitante demonstração "+stamp;
const unitName="Unidade Parque "+stamp, planName="Treino integral "+stamp, className="Treino funcional "+stamp;
const pipe=(text)=>"'"+String(text).replaceAll("'","''")+"'";
const sql=(statement)=>execFileSync("docker",["exec","wordpane-crm-local-postgres-1","psql","-qAt","-v","ON_ERROR_STOP=1","-U","postgres","-d","wordpane","-c",statement],{encoding:"utf8"}).trim();
const browser=await chromium.launch(process.env.LOCAL_TEST_CHROME ? {executablePath:process.env.LOCAL_TEST_CHROME} : {});
if (output) mkdirSync(output,{recursive:true});
try {
  const admin=await browser.newContext({viewport:{width:1440,height:950}});
  const login=await admin.request.post(base+"/api/auth/sign-in/email",{headers:{origin:base},
    data:{email:process.env.LOCAL_ADMIN_EMAIL,password:process.env.LOCAL_ADMIN_PASSWORD}});
  assert.equal(login.status(),200);
  assert.equal((await (await admin.request.get(base+"/api/health")).json()).version,version);
  const org=sql("select id from organization limit 1");
  sql(`insert into contact (id,organization_id,wa_identity,name)
    values (${pipe(member)},${pipe(org)},${pipe(member)},${pipe(name)}),(${pipe(guest)},${pipe(org)},${pipe(guest)},${pipe(guestName)})`);
  const financeSimulator=execFileSync("docker",["exec","wordpane-crm-local-app-1","node","-e",
    'const {lookup}=require("node:dns/promises"); Promise.all([lookup("api.asaas.com"),lookup("simulador")]).then(([a,b])=>console.log(a.address===b.address))'],
    {encoding:"utf8"}).trim()==="true";
  const leadId=member+"-oferta";
  if (financeSimulator) {
    const stage=sql(`select id from pipeline_stage where organization_id=${pipe(org)} and kind='open' order by position limit 1`);
    sql(`insert into lead(id,organization_id,contact_id,stage_id,currency)
      values(${pipe(leadId)},${pipe(org)},${pipe(member)},${pipe(stage)},'BRL')`);
    const path="/api/contacts/"+member+"/profile";
    const detail=await (await admin.request.get(base+path)).json();
    const profile=await admin.request.put(base+path,{headers:{origin:base},data:{
      name,phone:"55119"+String(stamp).slice(-8),notes:"",aiPaused:false,revision:detail.revision,
      profile:{...detail.profile,cpfCnpj:"52998224725",email:"gym-fixture@example.test",postalCode:"90000123",
        address:"Rua de teste",addressNumber:"100",province:"Centro",city:"Porto Alegre",state:"RS"},
    }});
    assert.equal(profile.status(),200);
  }
  const page=await admin.newPage();
  page.setDefaultTimeout(20_000);
  await page.goto(base+"/settings/modules/gym");
  await page.getByRole("heading",{name:"Academias",exact:true}).waitFor();
  const activate=page.getByRole("button",{name:"Ativar módulo",exact:true});
  if (await activate.isVisible()) await activate.click();
  await page.getByRole("link",{name:"Abrir Academias"}).click();
  await page.getByLabel("Nome da unidade").fill(unitName);
  await page.getByRole("button",{name:"Adicionar unidade",exact:true}).click();
  const unitChoice=page.getByRole("combobox",{name:"Unidade",exact:true});
  await unitChoice.getByRole("option",{name:unitName,exact:true}).waitFor({state:"attached"});
  await unitChoice.selectOption({label:unitName});
  await page.getByLabel("Nome do plano").fill(planName);
  await page.getByLabel("Valor da mensalidade em reais").fill("129.90");
  await page.getByRole("button",{name:"Criar plano",exact:true}).click();
  await page.getByText(planName,{exact:true}).waitFor();

  await page.goto(base+"/academias?guia=members&busca="+encodeURIComponent(name));
  const create=page.getByText("Nova matrícula",{exact:true});
  await create.waitFor();
  if (await create.locator("..").getAttribute("open")===null) await create.click();
  await page.getByRole("combobox",{name:"Contato",exact:true}).selectOption(member);
  const option=await page.locator("select[name=plan] option").filter({hasText:planName}).getAttribute("value");
  assert.ok(option);
  await page.locator("select[name=plan]").selectOption(option);
  if (financeSimulator) await page.getByRole("combobox",{name:"Negociação para vincular"}).selectOption(leadId);
  await page.getByRole("button",{name:"Criar matrícula",exact:true}).click();
  await page.getByRole("link",{name:new RegExp(name)}).waitFor();
  if (financeSimulator) {
    await page.getByRole("link",{name:new RegExp(name)}).click();
    await page.getByRole("combobox",{name:"Ambiente do Asaas"}).selectOption("production");
    await page.getByLabel("Primeiro vencimento").fill(new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo"}).format(new Date()));
    await page.getByRole("button",{name:"Criar assinatura no Asaas",exact:true}).click();
    await page.getByRole("link",{name:"Ver recorrência no Financeiro"}).waitFor();
    assert.match(sql(`select b.provider_id from recurring_billing b join gym_membership m on m.billing_id=b.id
      where b.organization_id=${pipe(org)} and m.contact_id=${pipe(member)}`),/^sub_local_/);
  }

  await page.goto(base+"/academias?guia=classes");
  const classForm=page.getByRole("button",{name:"Publicar turma"}).locator("..");
  await classForm.getByRole("combobox",{name:"Unidade",exact:true}).selectOption({label:unitName});
  await classForm.getByLabel("Modalidade ou título").fill(className);
  const now=new Date(), tomorrow=new Date(now.valueOf()+86400000);
  const day=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo"}).format(tomorrow);
  await classForm.getByLabel("Data",{exact:true}).fill(day);
  await classForm.getByLabel("Horário",{exact:true}).fill("17:00");
  await classForm.getByLabel("Vagas",{exact:true}).fill("1");
  await classForm.getByLabel("Aceitar aulas experimentais").check();
  await classForm.getByRole("button",{name:"Publicar turma"}).click();
  await page.getByRole("link",{name:new RegExp(className)}).click();
  await page.waitForURL("**/academias?guia=classes\&turma=*");
  const classId=new URL(page.url()).searchParams.get("turma");
  assert.ok(classId);
  await page.getByText("QR Code de presença",{exact:true}).click();
  const qr=page.getByRole("img",{name:"QR Code de check-in desta turma"});
  assert.match(await qr.getAttribute("src"),/^data:image\/png;base64,/);
  const qrLink=await page.getByRole("link",{name:"Abrir link de check-in"}).getAttribute("href");
  const token=randomBytes(32).toString("base64url"),hash=createHash("sha256").update(token).digest("hex");
  // Sessão de demonstração para exercitar o portal sem enviar e-mail.
  sql(`with inserted as (
      insert into customer_portal_member(organization_id,contact_id,email,role)
      values(${pipe(org)},${pipe(member)},${pipe(`qa-gym-${stamp}@example.test`)},'manager') returning id
    ) insert into customer_portal_session(organization_id,member_id,digest,expires_at)
      select ${pipe(org)},id,${pipe(hash)},now()+interval '1 hour' from inserted`);
  const client=await browser.newContext({viewport:{width:390,height:844}});
  await client.addCookies([{name:"wordpane_customer_portal",value:token,domain:"127.0.0.1",path:"/portal",httpOnly:true}]);
  const portal=await client.newPage();
  await portal.goto(base+"/portal?guia=academia");
  await portal.getByRole("heading",{name:"Minha academia",exact:true}).waitFor();
  const book=portal.getByRole("button",{name:"Reservar vaga",exact:true});
  await book.click();
  await portal.getByRole("status").getByText("Reserva confirmada.").waitFor();
  assert.ok(await portal.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if (output) await portal.screenshot({path:output+"/academia-portal-celular.png",fullPage:true});
  await page.reload();
  const reserve=page.getByRole("button",{name:"Reservar vaga",exact:true}).locator("..");
  await reserve.getByRole("combobox",{name:"Contato",exact:true}).selectOption(guest);
  await reserve.getByLabel("Aula experimental",{exact:true}).check();
  await reserve.getByRole("button",{name:"Reservar vaga",exact:true}).click();
  await page.getByRole("alert").getByText("Não há mais vagas nesta turma.").waitFor();
  await page.goto(base+`/agenda?vista=dia&data=${day}&tipo=gym`);
  await page.getByText(className,{exact:true}).first().waitFor();
  sql(`update gym_class set starts_at=now()-interval '5 minutes',ends_at=now()+interval '45 minutes' where organization_id=${pipe(org)} and id=${pipe(classId)}`);
  await portal.goto(qrLink);
  await portal.getByRole("button",{name:"Confirmar check-in",exact:true}).click();
  await portal.getByText("Sua presença já foi confirmada.").waitFor();
  assert.equal(sql(`select count(*) from gym_visit where organization_id=${pipe(org)} and contact_id=${pipe(member)}`),"1");

  await page.goto(base+"/contacts?contato="+encodeURIComponent(member));
  const birthday = page.getByRole("textbox", { name: "Data de nascimento", exact: true });
  const cpf = page.getByRole("textbox", { name: "CPF", exact: true });
  const [birthdayBounds, cpfBounds] = await Promise.all([birthday.boundingBox(), cpf.boundingBox()]);
  assert.ok(birthdayBounds && cpfBounds && Math.abs(birthdayBounds.y - cpfBounds.y) < 2 && cpfBounds.x > birthdayBounds.x);
  const birthdayParts = new Intl.DateTimeFormat("pt-BR",{day:"2-digit",month:"2-digit",timeZone:"America/Sao_Paulo"}).formatToParts(now);
  const birthdayText = birthdayParts.filter(({type}) => type !== "literal").map(({value}) => value).join("/");
  await birthday.fill("31/02");
  await page.getByRole("button",{name:"Salvar alterações"}).click();
  assert.equal(await birthday.getAttribute("aria-invalid"), "true");
  await birthday.fill(birthdayText.replace("/", ""));
  assert.equal(await birthday.inputValue(), birthdayText);
  await page.getByRole("button",{name:"Salvar alterações"}).click();
  await birthday.waitFor({state:"hidden"});
  assert.ok(sql(`select birthday_key from contact where organization_id=${pipe(org)} and id=${pipe(member)}`));
  await page.goto(base+"/settings/birthdays");
  await page.getByRole("combobox",{name:"Como acompanhar"}).selectOption("dashboard");
  await page.getByRole("button",{name:"Salvar automação"}).click();
  await page.getByRole("status").getByText("Configurações salvas.").waitFor();
  await page.goto(base+"/meu-dia");
  await page.getByRole("heading",{name:"Aniversários de hoje"}).waitFor();
  await page.getByRole("link",{name:new RegExp(name)}).waitFor();
  await page.goto(base+"/academias");
  if (output) await page.screenshot({path:output+"/academia-desktop.png",fullPage:true});
  console.log("Academias e aniversários verificados em 3220: matrícula, turma, capacidade, agenda, portal, QR, frequência e Meu dia.");
} finally {
  await browser.close();
}
