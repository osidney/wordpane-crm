import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import postgres from "postgres";

const base = process.env.AESTHETICS_TEST_URL || "http://127.0.0.1:3234";
const database = process.env.AESTHETICS_TEST_DATABASE;
if (!database || !["127.0.0.1","localhost"].includes(new URL(base).hostname)) {
  throw new Error("Use a instância local e informe o banco isolado em AESTHETICS_TEST_DATABASE.");
}
const sql = postgres(database, { connection:{ TimeZone:"UTC" } });
const chrome = process.env.LOCAL_TEST_CHROME;
const browser = await chromium.launch(chrome ? { executablePath:chrome } : {});
const suffix = Date.now().toString(36);
const contact = "aesthetics-qa-" + suffix;
const person = "Cliente Estética " + suffix;
const specialist = "Especialista " + suffix;
const procedure = "Limpeza facial " + suffix;
const plan = "Sessão de limpeza " + suffix;
const output = process.env.AESTHETICS_TEST_OUTPUT;

try {
  const staff = await browser.newContext({ viewport:{ width:1440,height:950 } });
  const credentials = {
    email:process.env.LOCAL_ADMIN_EMAIL || "esteticas-qa@example.test",
    password:process.env.LOCAL_ADMIN_PASSWORD || "senha-local-esteticas-123",
  };
  let sign = await staff.request.post(base+"/api/auth/sign-up/email",{
    headers:{ origin:base },data:{ ...credentials,name:"Operador Estética QA" },
  });
  if (!sign.ok()) sign = await staff.request.post(base+"/api/auth/sign-in/email",{headers:{origin:base},data:credentials});
  assert.equal(sign.status(),200);
  const [org] = await sql`select id from organization order by created_at limit 1`;
  assert.ok(org);
  await sql`insert into settings_module(organization_id,module) values(${org.id},'aesthetics'),(${org.id},'tasks')
    on conflict do nothing`;
  await sql`insert into contact(id,organization_id,wa_identity,name) values(${contact},${org.id},${contact},${person})`;
  const page = await staff.newPage();
  page.setDefaultTimeout(25000);
  await page.goto(base+"/esteticas?guia=catalog");
  const catalog = (heading) => page.getByRole("heading",{ name:heading,exact:true }).locator("..");
  const professionals = catalog("Profissionais");
  await professionals.getByLabel("Nome do profissional",{exact:true}).first().fill(specialist);
  await professionals.getByRole("button",{name:"Cadastrar profissional"}).click();
  await professionals.getByText(specialist,{exact:true}).waitFor();

  const procedures = catalog("Procedimentos");
  await procedures.getByLabel("Nome do procedimento",{exact:true}).first().fill(procedure);
  await procedures.getByLabel("Valor em reais",{exact:true}).first().fill("100,00");
  await procedures.getByRole("button",{name:"Cadastrar procedimento"}).click();
  await procedures.getByText(procedure,{exact:true}).waitFor();

  const offers = catalog("Modelos de pacote");
  await offers.getByLabel("Nome do modelo",{exact:true}).first().fill(plan);
  await offers.locator("select[name=procedureId]").first().selectOption({label:procedure});
  await offers.getByLabel("Sessões",{exact:true}).first().fill("1");
  await offers.getByLabel("Valor em reais",{exact:true}).first().fill("75,50");
  await offers.getByRole("button",{name:"Cadastrar modelo"}).click();
  await offers.getByText(plan,{exact:true}).waitFor();

  await page.goto(base+"/esteticas?guia=packages");
  const purchase = page.getByText("Registrar pacote",{exact:true});
  await purchase.waitFor();
  if (await purchase.locator("..").getAttribute("open")===null) await purchase.click();
  await page.locator("select[name=contactId]").selectOption(contact);
  const offerOption = page.locator("select[name=offerId] option").filter({ hasText:plan });
  await page.locator("select[name=offerId]").selectOption(await offerOption.getAttribute("value"));
  await page.getByRole("button",{name:"Registrar contratação"}).click();
  const packageLink = page.getByRole("link",{name:new RegExp(person)});
  await packageLink.waitFor();
  await packageLink.click();
  await page.waitForURL(url=>url.searchParams.has("pacote"));
  const packageId = new URL(page.url()).searchParams.get("pacote");
  const day = new Date();
  do { day.setUTCDate(day.getUTCDate()+1); } while(day.getUTCDay()===0 || day.getUTCDay()===6);
  const dayISO = day.toISOString().slice(0,10);
  const schedule = base+"/esteticas?guia=appointments&pacote="+packageId+"&dia="+dayISO;
  await page.goto(schedule);
  await page.locator("select[name=professionalId]").selectOption({label:specialist});
  let times = await page.locator("select[name=startsAt] option").all();
  assert.ok(times.length>2);
  await page.locator("select[name=startsAt]").selectOption(await times[1].getAttribute("value"));
  await page.getByRole("button",{name:"Confirmar agendamento"}).click();
  await page.getByRole("link",{name:new RegExp(person)}).waitFor();
  if (output) {
    await mkdir(output,{ recursive:true });
    await page.screenshot({ path:output+"/esteticas-agenda.png",fullPage:true });
  }

  await page.locator("select[name=professionalId]").selectOption({label:specialist});
  times = await page.locator("select[name=startsAt] option").all();
  await page.locator("select[name=startsAt]").selectOption(await times[1].getAttribute("value"));
  await page.getByRole("button",{name:"Confirmar agendamento"}).click();
  await page.getByText("O pacote não tem sessões livres para reservar.").waitFor();
  const [appointment] = await sql`select id,booking_id from aesthetics_appointment where organization_id=${org.id} and package_id=${packageId}`;
  assert.ok(appointment);

  await sql`update booking set scheduled_at=now()-interval '90 minutes' where organization_id=${org.id} and id=${appointment.booking_id}`;
  await page.goto(base+"/esteticas?guia=appointments&atendimento="+appointment.id);
  await page.getByRole("button",{name:"Concluir atendimento"}).click();
  await page.getByText("Atendimento concluído.").waitFor({timeout:2500}).catch(async()=>{
    await page.getByText("Estornar sessão",{exact:true}).waitFor();
  });
  const [completed] = await sql`select used_sessions from aesthetics_package where organization_id=${org.id} and id=${packageId}`;
  assert.equal(completed.used_sessions,1);
  await sql`update booking set status='realizada' where organization_id=${org.id} and id=${appointment.booking_id}`;
  const [same] = await sql`select used_sessions from aesthetics_package where organization_id=${org.id} and id=${packageId}`;
  assert.equal(same.used_sessions,1);

  await page.getByText("Estornar sessão",{exact:true}).click();
  await page.getByRole("button",{name:"Cancelar e devolver a sessão"}).click();
  await page.getByText("Cancelado",{exact:true}).first().waitFor();
  const [returned] = await sql`select used_sessions from aesthetics_package where organization_id=${org.id} and id=${packageId}`;
  assert.equal(returned.used_sessions,0);
  await page.getByRole("button",{name:"Criar tarefa de retorno"}).click();
  await page.getByText("Tarefa de retorno criada.").waitFor();
  const [task] = await sql`select id from crm_task where organization_id=${org.id} and title like ${"Retorno de estética%"+person}`;
  assert.ok(task);

  const mobile = await browser.newContext({ viewport:{ width:390,height:844 },storageState:await staff.storageState() });
  const phonePage = await mobile.newPage();
  await phonePage.goto(base+"/esteticas?guia=packages&pacote="+packageId);
  assert.ok(await phonePage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if (output) await phonePage.screenshot({ path:output+"/esteticas-pacotes-mobile.png",fullPage:true });
  console.log("Estéticas: catálogo, contratação, reserva, bloqueio de saldo, baixa, estorno, tarefa e largura móvel verificados.");
} finally {
  await browser.close();
  await sql.end();
}
