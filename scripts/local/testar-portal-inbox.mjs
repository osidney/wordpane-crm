// Somente no simulador local. Os testes de código requerem Mailpit local.
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import assert from "node:assert/strict";
const site = "http://127.0.0.1:3220",
  db = "wordpane-crm-local-postgres-1";
const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8" }).trim();
assert.equal(
  docker(
    "exec",
    "wordpane-crm-local-app-1",
    "printenv",
    "WORDPANE_LOCAL_SIMULATOR",
  ),
  "1",
);
assert.equal(
  docker("exec", "wordpane-crm-local-app-1", "printenv", "APP_BASE_URL"),
  site,
);
const sql = (q) =>
  docker(
    "exec",
    db,
    "psql",
    "-U",
    "postgres",
    "wordpane",
    "-v",
    "ON_ERROR_STOP=1",
    "-Atqc",
    q,
  );
assert.equal(sql("select count(*) from organization"), "1");
const id = randomUUID(),
  org = "(select id from organization)",
  email = id + "@example.test",
  token = randomBytes(32).toString("base64url"),
  digest = createHash("sha256").update(token).digest("hex");
const b = await chromium.launch({ channel: "chrome" });
try {
  sql(`begin;
insert into contact(id,organization_id,wa_identity,name) values('${id}',${org},'${id}','Lucas Martins');
insert into customer_portal_member(organization_id,id,contact_id,email,role) values(${org},'${id}','${id}','${email}','manager');
insert into customer_portal_session(organization_id,member_id,digest,expires_at) values(${org},'${id}','${digest}',now()+interval '15 minutes');commit;`);
  const p = await b.newPage({ serviceWorkers: "block" }),
    errors = [];
  p.setDefaultTimeout(6000);
  p.on("pageerror", (e) =>
    errors.push(p.url().split("?")[1] + " " + e.message.slice(0, 120)),
  );
  await p.route("**/*", (r) =>
    new URL(r.request().url()).origin === site ? r.continue() : r.abort(),
  );
  await p
    .context()
    .addCookies([
      { name: "wordpane_customer_portal", value: token, url: site },
    ]);
  assert.equal(
    sql(
      "select count(*) from smtp_settings where enabled and host='smtp.portal.test' and port=1025",
    ),
    "1",
  );
  const admin = await b.newContext({ serviceWorkers: "block" });
  assert.equal(
    (await admin.request.get(site + "/api/portal-inbox")).status(),
    403,
  );
  assert.equal(
    (
      await admin.request.post(site + "/api/auth/sign-in/email", {
        headers: { origin: site },
        data: {
          email: process.env.LOCAL_ADMIN_EMAIL,
          password: process.env.LOCAL_ADMIN_PASSWORD,
        },
      })
    ).status(),
    200,
  );
  const crm = await admin.newPage();
  crm.setDefaultTimeout(10000);
  crm.on("pageerror", (e) => errors.push(e.message.slice(0, 90)));
  await crm.route("**/*", (r) =>
    new URL(r.request().url()).origin === site ? r.continue() : r.abort(),
  );
  const button = (page, name) =>
    page.getByRole("button", { name, exact: true });
  const nav = async (path) => {
    await crm.goto(site + path);
    const later = button(crm, "Continuar depois");
    if (
      await later.waitFor({ timeout: 2000 }).then(
        () => true,
        () => false,
      )
    )
      await later.click();
  };
  await nav("/inbox");
  await crm.waitForTimeout(700);
  const title = "Dúvida na aula Integração " + id.slice(0, 6);
  await p.goto(site + "/portal?guia=solicitacoes&solicitacao=nova");
  await p.locator("[name=title]").fill(title);
  await p.locator("[name=body]").fill("Mensagem inicial");
  await button(p, "Enviar solicitação").click();
  await p.locator(".portal-thread").waitFor();
  const rid = new URL(p.url()).searchParams.get("solicitacao");
  assert.match(rid, /^[a-f0-9-]{36}$/);
  const check = async () =>
    (
      await (await admin.request.get(site + "/api/portal-inbox")).json()
    ).rows.find((r) => r.id === rid);
  assert.equal((await check()).unread, true);
  await crm.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await crm.getByText("Nova mensagem no portal", { exact: true }).waitFor();
  const card = crm.locator("li button").filter({ hasText: title }).first();
  await card.click();
  const reply = crm.getByLabel("Resposta no portal");
  await reply.waitFor();
  assert.equal((await check()).unread, false);
  console.log("Aviso, cartão, leitura e abertura OK");
  const owner = crm.locator("form select[aria-label=Responsável]");
  await owner.selectOption({ label: "QA Portal" });
  await crm.getByText("Responsável atualizado.").waitFor();
  assert((await check()).assigneeId);
  if (await button(crm,"Fechar aviso").first().isVisible()) await button(crm,"Fechar aviso").first().click();
  await reply.fill("Resposta da equipe");
  await p.locator("[name=body]").fill("Complemento do aluno");
  await button(p, "Enviar resposta").click();
  await p.getByText("Complemento do aluno").waitFor();
  const form = crm.locator("form").filter({ has: reply });
  await form.getByRole("button", { name: "Enviar", exact: true }).click();
  await crm.getByText(/A conversa mudou/).waitFor();
  await crm
    .getByText("Complemento do aluno", { exact: true })
    .first()
    .waitFor();
  await crm.waitForTimeout(550);
  assert.equal(await reply.inputValue(), "Resposta da equipe");
  await form
    .locator("[name=attachment]")
    .setInputFiles({
      name: "prova.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("arquivo local"),
    });
  await form.locator("select[name=status]").selectOption("resolved");
  await form.getByRole("button", { name: "Enviar", exact: true }).click();
  await crm.getByText("Atualização publicada no portal.").waitFor();
  await p.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await p.getByText("Resposta da equipe", { exact: true }).waitFor();
  const link = await p.locator(".portal-thread a").getAttribute("href");
  assert.equal(
    await (await p.request.get(site + link)).text(),
    "arquivo local",
  );
  assert.equal((await check()).status, "resolved");
  console.log("Atribuição, conflito, resposta, anexo e resolução OK");
  await p.locator("[name=body]").fill("Preciso de mais ajuda");
  await button(p, "Enviar resposta").click();
  await p.getByText("Preciso de mais ajuda").waitFor();
  assert.equal((await check()).status, "open");
  await nav("/meu-dia");
  await crm
    .locator('a[href*="portal=' + rid + '"]')
    .first()
    .click();
  await reply.waitFor();
  for (const width of [320, 390, 1280]) {
    await crm.setViewportSize({ width, height: 760 });
    await crm.waitForTimeout(300);
    assert(
      await crm.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      "overflow " + width,
    );
    const bounds = await reply.boundingBox();
    assert(
      bounds && bounds.x >= 0 && bounds.x + bounds.width <= width + 1,
      "compositor " + width,
    );
  }
  await nav("/results?tab=support");
  await crm.getByText(/Portal do cliente · visão geral/).waitFor();
  console.log("Reabertura, Meu Dia, 320/390/1280 e Resultados OK");
  assert.deepEqual(errors, []);
} finally {
  await b.close();
  sql(
    "delete from contact where organization_id=" + org + " and id='" + id + "'",
  );
}
