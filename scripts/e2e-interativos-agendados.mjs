import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { chromium, expect } from "playwright/test";

const base = "http://127.0.0.1:3220";
const api = base + "/api/agenda/chat";
const headers = { origin: base };
const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const sql = (query) => execFileSync("docker", [
  "exec", "wordpane-crm-local-postgres-1", "psql", "-qAt", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "wordpane", "-c", query,
], { encoding: "utf8" }).trim();

assert.equal(sql("select count(*) from organization"), "1");
assert.equal((await (await fetch(base + "/api/health")).json()).version, process.env.EXPECTED_CRM_VERSION ?? version);
const browser = await chromium.launch({ executablePath: process.env.LOCAL_TEST_CHROME });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const auth = await context.request.post(base + "/api/auth/sign-in/email", {
    headers, data: { email: process.env.LOCAL_ADMIN_EMAIL, password: process.env.LOCAL_ADMIN_PASSWORD },
  });
  assert.equal(auth.status(), 200);
  const suffix = randomUUID();
  const contactId = "qa-interativo-" + suffix;
  const conversationId = "qa-interativos-conversa-" + suffix;
  const phone = "5511901" + (Date.now() % 1000000).toString().padStart(6, "0");
  sql(`insert into contact(id,organization_id,wa_identity,phone,name)
       select '${contactId}',id,'${phone}','${phone}','Interativos agendados · demonstração' from organization;
       insert into conversation(id,organization_id,contact_id,last_inbound_at)
       select '${conversationId}',organization_id,id,now() from contact where id='${contactId}'`);

  const { settings } = await (await context.request.get(base + "/api/calendar/settings")).json();
  const date = new Intl.DateTimeFormat("sv-SE", { timeZone: settings.timezone }).format(new Date(Date.now() + 2 * 864e5));
  const time = "14:30";
  const page = await context.newPage();
  await page.goto(base + "/inbox?conversation=" + conversationId + "&acao=agendar");
  const dialog = page.getByRole("dialog", { name: "Agenda da conversa" });
  await dialog.getByLabel("Data").fill(date);
  await dialog.getByLabel("Horário").fill(time);

  async function submit(label, notice) {
    const [response] = await Promise.all([
      page.waitForResponse(response => response.url() === api && response.request().method() === "POST"),
      dialog.getByRole("button", { name: label, exact: true }).click(),
    ]);
    assert.equal(response.status(), 201, await response.text());
    await expect(dialog.getByRole("status")).toContainText(notice);
    return (await response.json()).id;
  }

  await dialog.getByText("Botões", { exact: true }).click();
  await dialog.getByLabel("Mensagem", { exact: true }).fill("Escolha como continuar");
  await dialog.getByLabel("Rótulo", { exact: true }).fill("Confirmar");
  await dialog.getByLabel("Resposta", { exact: true }).fill("confirmar");
  const buttonsId = await submit("Agendar botões", "Botões agendados");

  await dialog.getByText("Carrossel", { exact: true }).click();
  await dialog.getByLabel("Mensagem", { exact: true }).fill("Nossos serviços");
  for (const [index, title] of ["Básico", "Completo"].entries()) {
    const card = dialog.getByRole("group", { name: "Cartão " + (index + 1), exact: true });
    await card.getByLabel("Texto", { exact: true }).fill(title);
    await card.getByLabel("URL HTTPS da imagem").fill("https://exemplo.test/" + index + ".jpg");
    await card.getByLabel("Rótulo", { exact: true }).fill("Ver detalhes");
    await card.getByLabel("Ação", { exact: true }).selectOption("URL");
    await card.getByLabel("Link HTTPS", { exact: true }).fill("https://exemplo.test/planos/" + index);
  }
  if (process.env.SCHEDULED_INTERACTIVE_SCREENSHOT) {
    await dialog.screenshot({ path: process.env.SCHEDULED_INTERACTIVE_SCREENSHOT });
  }
  const carouselId = await submit("Agendar carrossel", "Carrossel agendado");
  await dialog.getByRole("button", { name: "Fechar", exact: true }).click();

  const notes = page.getByRole("complementary", { name: "Notas de mensagens agendadas" });
  await expect(notes).toContainText("Botões agendados");
  await expect(notes).toContainText("Carrossel agendado");
  assert.equal(sql(`select count(*) from message where conversation_id='${conversationId}' and wa_message_id is not null`), "0");
  sql(`update scheduled_chat set due=now()-interval '1 second' where id in ('${buttonsId}','${carouselId}')`);
  await expect.poll(() => sql(`select count(*) from scheduled_chat where status='sent' and id in ('${buttonsId}','${carouselId}')`), { timeout: 18000 }).toBe("2");

  const sent = JSON.parse(sql(`select json_agg(interactive_preview order by interactive_preview->>'type') from message
    where conversation_id='${conversationId}' and wa_message_id like 'uaz:%'`));
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[0].buttons, [{ id: "confirmar", text: "Confirmar", type: "REPLY" }]);
  assert.deepEqual(sent[1].cards.map(card => card.text), ["Básico", "Completo"]);

  const cancelId = randomUUID();
  const body = {
    action: "interactive", target: { conversationId }, id: cancelId, date, time,
    interactive: { type: "buttons", text: "Cancelamento simulado", buttons: [{ id: "teste", text: "Testar", type: "REPLY" }] },
  };
  for (const response of await Promise.all([1, 2].map(() => context.request.post(api, { headers, data: body })))) {
    assert.equal(response.status(), 201, await response.text());
  }
  assert.equal(sql(`select count(*) from scheduled_chat where id='${cancelId}'`), "1");
  assert.equal((await context.request.post(api, { headers, data: { ...body, interactive: { ...body.interactive, text: "Outro conteúdo" } } })).status(), 409);
  assert.equal((await context.request.delete(api, { headers, data: { id: cancelId } })).status(), 200);
  assert.equal(sql(`select status from scheduled_chat where id='${cancelId}'`), "cancelled");

  const invalid = { ...body, id: randomUUID(), interactive: { ...body.interactive, buttons: [{ id: "http://exemplo.test/", text: "Abrir", type: "URL" }] } };
  assert.equal((await context.request.post(api, { headers, data: invalid })).status(), 422);
  assert.equal(sql(`select count(*) from scheduled_chat where id='${invalid.id}'`), "0");
  console.log("Botões, carrossel, envio pela Uazapi simulada, cancelamento, idempotência e validação passaram.");
} finally {
  await browser.close();
}
