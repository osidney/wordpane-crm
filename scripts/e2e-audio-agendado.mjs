import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { chromium, expect } from "playwright/test";

const base = "http://127.0.0.1:3220";
const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const fixture = readFileSync(new URL("../tests/fixtures/nota-chrome.webm", import.meta.url));
const headers = { origin: base };
const sql = (query) => execFileSync("docker", [
  "exec", "wordpane-crm-local-postgres-1", "psql", "-qAt", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "wordpane", "-c", query,
], { encoding: "utf8" }).trim();

assert.equal(sql("select count(*) from organization"), "1");
const versionResponse = await fetch(base + "/api/health");
assert.equal((await versionResponse.json()).version, version);

const browser = await chromium.launch({
  executablePath: process.env.LOCAL_TEST_CHROME,
  args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
});
const context = await browser.newContext({ permissions: ["microphone"], viewport: { width: 390, height: 844 } });

try {
  const session = await context.request.post(base + "/api/auth/sign-in/email", {
    headers,
    data: { email: process.env.LOCAL_ADMIN_EMAIL, password: process.env.LOCAL_ADMIN_PASSWORD },
  });
  assert.equal(session.status(), 200);
  const ref = randomUUID();
  const person = "qa-audio-" + ref;
  const chat = "qa-conversa-" + ref;
  const phone = "5511900" + (Date.now() % 1000000).toString().padStart(6, "0");
  sql(`insert into contact(id,organization_id,wa_identity,phone,name) select '${person}',id,'${phone}','${phone}','Áudio agendado · demonstração' from organization;
       insert into conversation(id,organization_id,contact_id,last_inbound_at) select '${chat}',organization_id,id,now() from contact where id='${person}'`);

  const calendar = await context.request.get(base + "/api/calendar/settings");
  const { settings } = await calendar.json();
  const date = new Intl.DateTimeFormat("sv-SE", { timeZone: settings.timezone }).format(new Date(Date.now() + 2 * 864e5));
  const time = "14:00";
  const agenda = base + "/api/agenda/chat";

  const page = await context.newPage();
  await page.goto(base + "/inbox?conversation=" + chat + "&acao=agendar");
  const dialog = page.getByRole("dialog", { name: "Agenda da conversa" });
  await dialog.getByText("Áudio", { exact: true }).click();
  await dialog.getByLabel("Data").fill(date);
  await dialog.getByLabel("Horário").fill(time);
  await dialog.getByRole("button", { name: "Gravar áudio" }).click();
  await expect(dialog.getByRole("button", { name: "Parar e ouvir" })).toBeVisible();
  await expect.poll(() => dialog.locator("[data-voice-recorder]").textContent(), { timeout: 5000 }).toContain("0:01");
  await dialog.getByRole("button", { name: "Parar e ouvir" }).click();
  await dialog.getByRole("button", { name: "Usar esta gravação" }).click();
  await expect(dialog.getByText(/nota-de-voz\./)).toBeVisible();
  assert.equal(sql(`select count(*) from message where conversation_id='${chat}' and type='audio'`), "0");
  if (process.env.SCHEDULED_AUDIO_SCREENSHOT) await dialog.screenshot({ path: process.env.SCHEDULED_AUDIO_SCREENSHOT });

  const ack = page.waitForResponse(response => response.url().includes("/api/agenda/chat/audio"));
  await dialog.getByRole("button", { name: "Agendar áudio" }).click();
  const scheduled = await ack;
  assert.equal(scheduled.status(), 201, await scheduled.text());
  const { id } = await scheduled.json();
  await expect(dialog.getByRole("status")).toContainText("Áudio agendado");
  await dialog.getByRole("button", { name: "Fechar", exact: true }).click();
  await expect(page.getByRole("complementary", { name: "Notas de mensagens agendadas" })).toContainText("Áudio agendado");
  assert.equal(sql(`select j.status || ':' || a.voice || ':' || a.mime_type from scheduled_chat j join scheduled_chat_audio a on a.job_id=j.id where j.id='${id}'`),
    "pending:true:audio/ogg; codecs=opus");
  assert.equal(sql(`select count(*) from message where conversation_id='${chat}' and type='audio'`), "0");

  sql(`update scheduled_chat set due=now()-interval '1 second' where id='${id}'`);
  await expect.poll(() => sql(`select status from scheduled_chat where id='${id}'`), { timeout: 18000 }).toBe("sent");
  assert.equal(sql(`select count(*) from message where conversation_id='${chat}' and type='audio' and wa_message_id like 'uaz:%'`), "1");
  assert.equal(sql(`select count(*) from scheduled_chat_audio where job_id='${id}'`), "0");

  const postFile = (jobId, mimeType = "audio/webm") => context.request.post(agenda + "/audio?conversationId=" + chat, {
    headers, multipart: { id: jobId, date, time, file: { name: "arquivo.webm", mimeType, buffer: fixture } },
  });
  const invalidId = randomUUID();
  assert.equal((await postFile(invalidId, "image/png")).status(), 415);
  assert.equal(sql(`select count(*) from scheduled_chat where id='${invalidId}'`), "0");
  const cancelled = randomUUID();
  const results = await Promise.all([postFile(cancelled), postFile(cancelled)]);
  for (const result of results) assert.equal(result.status(), 201, await result.text());
  assert.equal(sql(`select count(*) from scheduled_chat_audio where job_id='${cancelled}' and not voice`), "1");
  const removed = await context.request.delete(agenda, { headers, data: { id: cancelled } });
  assert.equal(removed.status(), 200);
  assert.equal(sql(`select count(*) from scheduled_chat_audio where job_id='${cancelled}'`), "0");
  assert.equal(sql(`select status from scheduled_chat where id='${cancelled}'`), "cancelled");

  const movedRecipient = randomUUID();
  assert.equal((await postFile(movedRecipient)).status(), 201);
  sql(`update contact set phone='${phone.slice(0, -1)}${phone.endsWith("0") ? "1" : "0"}' where id='${person}';
       update scheduled_chat set due=now()-interval '1 second' where id='${movedRecipient}'`);
  await expect.poll(() => sql(`select status from scheduled_chat where id='${movedRecipient}'`), { timeout: 18000 }).toBe("failed");
  assert.equal(sql(`select count(*) from message where conversation_id='${chat}' and type='audio'`), "1");
  assert.equal(sql(`select count(*) from scheduled_chat_audio where job_id='${movedRecipient}'`), "0");

  const textId = randomUUID();
  const textJob = await context.request.post(agenda, {
    headers, data: { action: "message", target: { conversationId: chat }, id: textId, date, time, body: "Texto de teste da Agenda" },
  });
  assert.equal(textJob.status(), 201);
  assert.equal((await context.request.delete(agenda, { headers, data: { id: textId } })).status(), 200);
  console.log("Gravação, agendamento, envio simulado, anexo, reenvio idempotente, cancelamento, troca de destinatário e texto passaram.");
} finally {
  await browser.close();
}
