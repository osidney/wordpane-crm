import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { chromium, expect } from "playwright/test";

const base = "http://127.0.0.1:3220";
const origin = { origin: base };
const botHeaders = { "X-API-Key": process.env.BOT_API_KEY };
const inSandbox = execFileSync("docker", ["exec", "wordpane-crm-local-app-1", "printenv", "WORDPANE_LOCAL_SIMULATOR"], { encoding: "utf8" });
assert.equal(inSandbox.trim(), "1");
assert.equal((await (await fetch(base + "/api/health")).json()).version, "2.12.1-br.89");
const sql = (query) => execFileSync("docker", [
  "exec", "wordpane-crm-local-postgres-1", "psql", "-qAt", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "wordpane", "-c", query,
], { encoding: "utf8" }).trim();
assert.equal(sql("select count(*) from organization"), "1");

const browser = await chromium.launch({ executablePath: process.env.LOCAL_TEST_CHROME });
const context = await browser.newContext({ viewport: { width: 390, height: 900 } });
const suffix = randomUUID();
const contactIds = [0, 1, 2].map((index) => `qa-cadencia-${index}-${suffix}`);
const chats = contactIds.map((id) => id + "-chat");
const profileUrl = base + "/api/agent/profile";
let originalMode;
try {
  const auth = await context.request.post(base + "/api/auth/sign-in/email", {
    headers: origin, data: { email: process.env.LOCAL_ADMIN_EMAIL, password: process.env.LOCAL_ADMIN_PASSWORD },
  });
  assert.equal(auth.status(), 200);
  const { user } = await auth.json();
  assert.ok(user.name);
  for (const [index, id] of contactIds.entries()) {
    const phone = "5511902" + ((Date.now() + index) % 1000000).toString().padStart(6, "0");
    sql(`insert into contact(id,organization_id,wa_identity,phone,name)
      select '${id}',id,'${phone}','${phone}','Assinatura e cadência · demonstração' from organization;
      insert into conversation(id,organization_id,contact_id,last_inbound_at)
      select '${chats[index]}',organization_id,id,now() from contact where id='${id}'`);
  }
  const page = await context.newPage();
  const toggle = page.getByRole("button", { name: "Assinatura das respostas" });
  const message = page.getByPlaceholder("Escreva uma resposta…");
  const open = (id) => page.goto(base + "/inbox?conversation=" + id);
  const service = (id) => base + "/api/conversations/" + id;

  async function send(text) {
    await message.fill(text);
    const [response] = await Promise.all([
      page.waitForResponse(r => r.url() === service(chats[0]) + "/messages" && r.request().method() === "POST"),
      page.getByRole("button", { name: "Enviar", exact: true }).click(),
    ]);
    assert.equal(response.status(), 200, await response.text());
    const { messageId } = await response.json();
    const { messages } = await (await context.request.get(service(chats[0]) + "/messages")).json();
    return messages.find(item => item.id === messageId).text;
  }

  await open(chats[0]);
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  assert.equal(await send("Resposta manual assinada"), "Resposta manual assinada\n\n— " + user.name.replace(/\s+/gu, " ").trim());
  await page.getByRole("tab", { name: "Nota interna" }).click();
  await page.getByRole("textbox", { name: "Nota interna" }).fill("Nota sem assinatura de atendimento");
  const [note] = await Promise.all([
    page.waitForResponse(r => r.url() === service(chats[0]) + "/notes" && r.request().method() === "POST"),
    page.getByRole("button", { name: "Salvar nota", exact: true }).click(),
  ]);
  assert.ok(note.ok(), await note.text());
  const savedNote = (await note.json()).nota;
  assert.equal(savedNote.texto, "Nota sem assinatura de atendimento");
  await open(chats[1]);
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await open(chats[0]);
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  assert.equal(await send("Resposta manual sem assinatura"), "Resposta manual sem assinatura");

  originalMode = (await (await context.request.get(profileUrl)).json()).profile.responseCadence;
  const cadence = async (mode, label) => {
    await page.goto(base + "/agent");
    await page.getByLabel("Ritmo das respostas automáticas").selectOption({ label });
    const [response] = await Promise.all([
      page.waitForResponse(r => r.url() === profileUrl && r.request().method() === "PUT"),
      page.getByRole("button", { name: "Salvar comportamento" }).click(),
    ]);
    assert.equal(response.status(), 200, await response.text());
    assert.equal((await (await context.request.get(profileUrl)).json()).profile.responseCadence, mode);
  };
  const botSend = async (id, text) => {
    sql(`update conversation set last_inbound_at=now(), ai_enabled=true, handoff_at=null where id='${id}'`);
    const start = performance.now();
    const response = await context.request.post(base + "/api/bot/messages", { headers: botHeaders, data: { conversationId: id, text } });
    return { response, elapsed: performance.now() - start };
  };
  const long = "Este é um texto longo de teste para verificar o ritmo da resposta automática. ".repeat(7).trim();
  await cadence("natural", "Natural");
  sql(`update conversation set message_signature_enabled=true where id='${chats[2]}'`);
  const natural = await botSend(chats[2], long);
  assert.equal(natural.response.status(), 200, await natural.response.text());
  const { messageId: aiId } = await natural.response.json();
  const { messages: aiMessages } = await (await context.request.get(service(chats[2]) + "/messages")).json();
  assert.equal(aiMessages.find(item => item.id === aiId).text, long);
  assert.ok(natural.elapsed >= 2200, `Pausa natural curta demais: ${natural.elapsed} ms`);

  const paused = botSend(chats[2], "Pausar enquanto resposta ".repeat(17));
  await delay(500);
  const stop = await context.request.patch(service(chats[2]), { headers: origin, data: { aiEnabled: false } });
  assert.equal(stop.status(), 200);
  const prevented = await paused;
  assert.equal(prevented.response.status(), 409);
  assert.equal((await prevented.response.json()).error.code, "ai_paused");

  await cadence("immediate", "Sem pausa adicional");
  const quick = await botSend(chats[2], long);
  assert.equal(quick.response.status(), 200, await quick.response.text());
  assert.ok(natural.elapsed - quick.elapsed >= 1400, `Diferença de ritmo: ${natural.elapsed - quick.elapsed} ms`);

  console.log("OK: assinatura por conversa, persistência, envio com e sem assinatura, cadência e bloqueio ao pausar a IA.");
} finally {
  if (originalMode) {
    await context.request.put(profileUrl, { headers: origin, data: { responseCadence: originalMode } });
  }
  await browser.close();
  sql(`delete from contact where id in (${contactIds.map(id => "'" + id + "'").join(",")})`);
}
