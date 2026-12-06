import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import postgres from "postgres";
import { chromium } from "playwright";

const base = process.env.PORTAL_TEST_URL ?? "http://127.0.0.1:3229";
const database = process.env.PORTAL_TEST_DATABASE;
const capture = process.env.PORTAL_TEST_MAIL_CAPTURE;
const output = process.env.PORTAL_TEST_OUTPUT;
assert.ok(database && capture, "Informe banco isolado e captura do SMTP de teste.");
assert.ok(["127.0.0.1", "localhost"].includes(new URL(base).hostname));
assert.ok(["127.0.0.1", "localhost"].includes(new URL(database).hostname));
if (output) mkdirSync(output, { recursive: true });

const sql = postgres(database);
const browser = await chromium.launch(process.env.PORTAL_TEST_CHROME ? { executablePath: process.env.PORTAL_TEST_CHROME } : {});
const stamp = Date.now();
const clientEmail = `cliente-${stamp}@example.test`;
const financeEmail = `financeiro-${stamp}@example.test`;
const otherEmail = `outro-${stamp}@example.test`;
const supportEmail = `suporte-${stamp}@example.test`;
const staffEmail = "operador-portal@example.test";
const password = "senha-isolada-de-teste-portal";

async function emailText(address, pattern) {
  for (let attempt = 0; attempt < 80; attempt++) {
    const mails = existsSync(capture) ? readFileSync(capture, "utf8").trim().split("\n").filter(Boolean).map(line => JSON.parse(line)) : [];
    for (const item of mails.filter(item => item.recipient === `<${address}>`).reverse()) {
      const text = execFileSync("python3", ["-c",
        "from email import policy\nfrom email.parser import BytesParser\nimport sys\nprint(BytesParser(policy=policy.default).parse(sys.stdin.buffer).get_body(preferencelist=('plain',)).get_content())"],
      { input: item.data, encoding: "utf8" });
      if (pattern.test(text)) return text;
    }
    await delay(250);
  }
  throw new Error("O SMTP de teste não capturou o e-mail esperado.");
}

async function loginPortal(address, mobile = false, invalid = false) {
  const context = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 930 } });
  const page = await context.newPage();
  page.setDefaultTimeout(90_000);
  await page.goto(base + "/portal");
  if (output && invalid) await page.screenshot({ path: output + "/login-portal.png" });
  await page.getByLabel("E-mail", { exact: true }).fill(address);
  await page.getByRole("button", { name: "Receber código" }).click();
  const code = (await emailText(address, /^\d{6}$/m)).match(/^\d{6}$/m)?.[0];
  assert.ok(code);
  await page.getByLabel("Código de acesso").waitFor();
  if (invalid) {
    await page.getByLabel("Código de acesso").fill(code === "000000" ? "000001" : "000000");
    await page.getByRole("button", { name: "Entrar no portal" }).click();
    await page.getByRole("alert").getByText(/Código inválido/).waitFor();
  }
  await page.getByLabel("Código de acesso").fill(code);
  await page.getByRole("button", { name: "Entrar no portal" }).click();
  await page.getByRole("heading", { name: /Olá,/ }).waitFor();
  return { page, context };
}

try {
  const staff = await browser.newContext({ viewport: { width: 1440, height: 930 } });
  const credentials = { email: staffEmail, password };
  let auth = await staff.request.post(base + "/api/auth/sign-up/email", { headers: { origin: base }, data: { ...credentials, name: "Operador Portal QA" } });
  if (!auth.ok()) auth = await staff.request.post(base + "/api/auth/sign-in/email", { headers: { origin: base }, data: credentials });
  assert.equal(auth.status(), 200);
  const [org] = await sql`select id from organization limit 1`;
  assert.ok(org);
  const codeLogin = await staff.request.put(base + "/api/settings/smtp", {
    headers: { origin: base },
    data: { enabled: true, pinLoginEnabled: false, host: "localhost", port: 8466, security: "tls", username: "teste@crm.example", password: "smtp-ficticio", fromEmail: "portal@example.test", replyTo: "" },
  });
  assert.equal(codeLogin.status(), 200);
  const first = "qa-portal-a-" + stamp;
  const second = "qa-portal-b-" + stamp;
  await sql`insert into contact (id,organization_id,wa_identity,name)
    values (${first},${org.id},${first},'Vila Aurora'),(${second},${org.id},${second},'Empresa separada')`;
  const [stage] = await sql`select id from pipeline_stage where organization_id=${org.id} order by position limit 1`;
  assert.ok(stage);
  for (const [contact, prefix] of [[first, "principal"], [second, "isolada"]]) {
    const lead = contact + "-oferta", conversation = contact + "-conversa";
    await sql`insert into lead (id,organization_id,contact_id,stage_id) values (${lead},${org.id},${contact},${stage.id})`;
    await sql`insert into conversation (id,organization_id,contact_id) values (${conversation},${org.id},${contact})`;
    await sql`insert into asaas_charge
      (id,organization_id,lead_id,conversation_id,environment,fingerprint,payer_key,amount_cents,description,due_date,billing_type,create_state,provider_id,payment_status,invoice_url)
      values (${contact+"-a"},${org.id},${lead},${conversation},'production','aberta','ficticio',12990,${"Fatura aberta "+prefix},'2030-12-18','PIX','ready',${contact+"-asaas-a"},'PENDING','https://www.asaas.com/i/portal-ficticio'),
             (${contact+"-p"},${org.id},${lead},${conversation},'production','paga','ficticio',8990,${"Fatura paga "+prefix},'2030-12-03','PIX','ready',${contact+"-asaas-p"},'RECEIVED','https://www.asaas.com/i/portal-ficticio')`;
    await sql`insert into crm_proposal (organization_id,contact_id,title,total_cents,billing_type,due_date,valid_until,status,content,payer_snapshot)
      values (${org.id},${contact},${"Proposta publicada "+prefix},45000,'PIX','2030-12-31','2030-12-28','published','{}','{}'),
             (${org.id},${contact},${"Rascunho privado "+prefix},45000,'PIX','2030-12-31','2030-12-28','draft','{}','{}')`;
  }
  await sql`insert into settings_module (organization_id,module) values (${org.id},'tasks'),(${org.id},'proposals') on conflict do nothing`;
  await sql`delete from settings_module where organization_id=${org.id} and module='customer_portal'`;
  assert.equal((await staff.request.get(base + "/portal", { timeout: 90_000 })).status(), 404);
  const admin = await staff.newPage();
  admin.setDefaultTimeout(90_000);
  await admin.goto(base + "/settings/modules/customer_portal");
  await admin.getByRole("button", { name: "Ativar módulo", exact: true }).click();
  await admin.getByRole("link", { name: "Abrir atendimento" }).click();
  await admin.getByRole("heading", { name: "Atendimento do portal" }).waitFor();

  for (const [contactId, email, role] of [[first, clientEmail, "manager"], [first, financeEmail, "finance"], [second, otherEmail, "support"]]) {
    await admin.getByRole("combobox", { name: "Contato", exact: true }).selectOption(contactId);
    await admin.getByLabel("E-mail", { exact: true }).fill(email);
    await admin.getByRole("combobox", { name: "Permissão" }).selectOption(role);
    await admin.getByRole("button", { name: "Enviar convite" }).click();
    await admin.getByRole("status").getByText("Convite enviado.").waitFor();
    await emailText(email, /recebeu acesso ao portal/i);
  }

  const { page: client, context: clientContext } = await loginPortal(clientEmail, false, true);
  await client.getByRole("link", { name: "Nova solicitação" }).click();
  await client.getByLabel("Assunto").fill("Ajuste no site institucional");
  await client.getByLabel("Como podemos ajudar?").fill("Precisamos atualizar o endereço da unidade no site.");
  await client.locator('input[type=file]').setInputFiles({ name: "endereco.txt", mimeType: "text/plain", buffer: Buffer.from("Conteúdo de teste do cliente") });
  await client.getByRole("button", { name: "Enviar solicitação" }).click();
  await client.getByRole("heading", { name: "Ajuste no site institucional" }).waitFor();
  const thread = client.url();
  const file = await client.getByRole("link", { name: "endereco.txt" }).getAttribute("href");
  assert.equal((await clientContext.request.get(base + file)).status(), 200);
  if (output) await client.screenshot({ path: output + "/solicitacao-portal.png" });

  await admin.reload();
  await admin.locator(`a[href="/atendimento-portal?solicitacao=${new URL(thread).searchParams.get("solicitacao")}"]`).click();
  await admin.getByRole("button", { name: "Criar tarefa interna" }).click();
  await admin.getByRole("link", { name: "Abrir tarefa interna" }).waitFor();
  await admin.getByRole("combobox", { name: "Situação" }).selectOption("waiting");
  await admin.getByLabel("Resposta visível ao cliente").fill("Pode confirmar o novo número do imóvel?");
  await admin.getByRole("button", { name: "Publicar atualização" }).click();
  await admin.getByRole("status").getByText("Atualização publicada no portal.").waitFor();
  await emailText(clientEmail, /solicitação foi atualizada/i);

  await client.goto(base + "/portal");
  await client.getByRole("link", { name: /Solicitações aguardando sua resposta/ }).waitFor();
  if (output) await client.screenshot({ path: output + "/visao-geral-portal.png" });
  await client.goto(thread);
  await client.getByText("Pode confirmar o novo número do imóvel?").waitFor();
  await client.getByLabel("Responder à equipe").fill("O número novo é 123.");
  await client.getByRole("button", { name: "Enviar resposta" }).click();
  await client.getByText("O número novo é 123.").waitFor();
  await client.getByText("Aberta", { exact: true }).waitFor();

  const mobile = await loginPortal(financeEmail, true);
  assert.equal(await mobile.page.getByRole("link", { name: "Solicitações", exact: true }).count(), 0);
  assert.equal((await mobile.context.request.get(thread)).status(), 404);
  assert.equal((await mobile.context.request.get(base + file)).status(), 404);
  await mobile.page.getByRole("link", { name: "Financeiro", exact: true }).click();
  await mobile.page.getByRole("heading", { name: "Faturas em aberto" }).waitFor();
  assert.ok(await mobile.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await mobile.page.getByText("Fatura aberta principal").waitFor();
  await mobile.page.getByText("Fatura paga principal").waitFor();
  assert.equal(await mobile.page.getByText("Fatura aberta isolada").count(), 0);
  if (output) await mobile.page.screenshot({ path: output + "/financeiro-portal-celular.png" });
  await mobile.page.getByRole("link", { name: "Propostas", exact: true }).click();
  await mobile.page.getByText("Proposta publicada principal").waitFor();
  assert.equal(await mobile.page.getByText("Rascunho privado principal").count(), 0);
  assert.equal(await mobile.page.getByText("Proposta publicada isolada").count(), 0);

  const other = await loginPortal(otherEmail);
  assert.equal((await other.context.request.get(thread)).status(), 404);
  assert.equal((await other.context.request.get(base + file)).status(), 404);
  assert.ok([307, 404].includes((await clientContext.request.get(base + "/atendimento-portal", { maxRedirects: 0 })).status()));

  await client.goto(base + "/portal?guia=cadastro");
  await client.getByLabel("CEP", { exact: true }).fill("90000-123");
  await client.getByRole("button", { name: "Salvar alterações" }).click();
  await client.getByRole("status").getByText("Cadastro atualizado.").waitFor();
  await client.getByLabel("E-mail", { exact: true }).fill(supportEmail);
  await client.getByRole("button", { name: "Convidar colega" }).click();
  await emailText(supportEmail, /recebeu acesso ao portal/i);
  const support = await loginPortal(supportEmail);
  assert.equal((await support.context.request.get(base + "/portal?guia=financeiro")).status(), 404);
  await client.getByText(supportEmail, { exact: true }).locator("..").getByRole("button", { name: "Remover acesso" }).click();
  await client.getByText(supportEmail, { exact: true }).waitFor({ state: "detached" });
  await support.page.goto(base + "/portal");
  await support.page.getByRole("heading", { name: "Acesse seu portal" }).waitFor();

  await admin.goto(base + "/settings/modules/customer_portal");
  await admin.getByRole("button", { name: "Desativar módulo", exact: true }).click();
  await admin.getByRole("button", { name: "Ativar módulo", exact: true }).waitFor();
  assert.equal((await clientContext.request.get(base + "/portal", { maxRetries: 2 })).status(), 404);
  await admin.getByRole("button", { name: "Ativar módulo", exact: true }).click();
  await admin.getByRole("button", { name: "Desativar módulo", exact: true }).waitFor();
  await client.goto(base + "/portal");
  await client.getByRole("heading", { name: "Acesse seu portal" }).waitFor();
  console.log("Portal: módulo, convites/SMTP, PIN inválido e válido, solicitação e anexo, tarefa, resposta, isolamento e revogação verificados.");
} finally {
  await browser.close();
  await sql.end();
}
