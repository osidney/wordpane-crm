// Injeta um evento no worker de uma sessão isolada. Não cria inscrição,
// não pede permissão e não publica notificações no sistema operacional.
import assert from "node:assert/strict";
import { chromium } from "playwright";
const origin = "http://127.0.0.1:3220";
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const ctx = await browser.newContext();
  await ctx.route("**/*", (r) =>
    new URL(r.request().url()).origin === origin ? r.continue() : r.abort(),
  );
  const page = await ctx.newPage();
  await page.goto(origin + "/login", { waitUntil: "domcontentloaded" });
  const worker =
    ctx.serviceWorkers()[0] ??
    (await ctx.waitForEvent("serviceworker", { timeout: 8000 }));
  assert.equal(worker.url(), origin + "/sw.js");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  const calls = await worker.evaluate(async () => {
    const notices = [];
    self.registration.showNotification = async (title, options) => {
      notices.push({ title, ...options });
    };
    for (const conversationId of ["//example.invalid", "abc-123"]) {
      const event = new PushEvent("push", {
        data: JSON.stringify({
          type: "inbox",
          conversationId,
          body: "conteudo-privado",
          url: "https://example.invalid/",
        }),
      });
      let pending;
      event.waitUntil = (p) => {
        pending = p;
      };
      self.dispatchEvent(event);
      await pending;
    }
    return notices;
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].silent, true);
  assert.equal(calls[0].data.url, "/inbox?conversation=abc-123");
  assert.doesNotMatch(
    JSON.stringify(calls),
    /conteudo-privado|example\.invalid/,
  );
  console.log(
    "Worker local OK · evento simulado, aviso silencioso, destino interno e conteúdo protegido",
  );
} finally {
  await browser.close();
}
