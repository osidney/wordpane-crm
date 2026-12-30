// Apenas o ambiente Docker local. Nenhum pedido é enviado a contas Google reais.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright";

const origin = "http://127.0.0.1:3220";
const { LOCAL_ADMIN_EMAIL: email, LOCAL_ADMIN_PASSWORD: password } = process.env;
assert.ok(email && password, "Use as variáveis de teste do CRM local.");
const token = "privado-" + randomUUID();
const changes = new Set();

function simulate(method, id = "", dates = {}) {
  if (method !== "POST") assert.ok(changes.has(id) && /^evt_local_[a-z0-9-]+$/.test(id));
  const path = "/calendars/primary/events" + (id ? "/" + id : "");
  const script = `
    const response = await fetch("http://127.0.0.1:8082" + ${JSON.stringify(path)}, {
      method: ${JSON.stringify(method)}, redirect: "error",
      headers: {authorization:"Bearer google-token-local","content-type":"application/json"},
      body: ${JSON.stringify(JSON.stringify({ summary: token, ...dates }))}
    });
    if (!response.ok) throw Error("HTTP " + response.status);
    if (response.status !== 204) process.stdout.write((await response.json()).id);
  `;
  const result = execFileSync("docker", ["exec", "-i", "wordpane-crm-local-simulador-1",
    "node", "--input-type=module", "-"], { input: script, encoding: "utf8" });
  if (method === "POST") changes.add(result);
  if (method === "DELETE") changes.delete(id);
  return result;
}

const day = (date) => ({ date });
const first = "2026-12-31", second = "2027-01-01", end = "2027-01-02";
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || "chrome", headless: true });
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 980 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo",
    serviceWorkers: "block",
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.name));
  page.setDefaultTimeout(25000);
  const auth = await page.request.post(origin + "/api/auth/sign-in/email", {
    headers: { origin }, data: { email, password }, maxRedirects: 0,
  });
  assert.equal(auth.status(), 200);
  await context.route("**/*", route => {
    const req = route.request();
    if (new URL(req.url()).origin !== origin) return route.abort();
    return ["GET", "HEAD"].includes(req.method()) ? route.continue() : route.fulfill({ status: 204 });
  });
  const navigate = async path => {
    const res = await page.goto(origin + path, { waitUntil: "domcontentloaded" });
    assert.equal(res.status(), 200);
    assert.ok(!(await page.content()).includes(token), "Título privado saiu do servidor.");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  };
  await navigate("/settings/modules/calendar");
  const preference = page.locator("#google-visibility");
  assert.notEqual(await preference.inputValue(), "hidden");
  assert.equal(await preference.locator("option").count(), 3);
  console.log("Configuração do Google disponível com as três opções.");
  const query = (date, view = "dia", filter = "tipo=google") =>
    "/agenda?vista=" + view + "&data=" + date + "&" + filter;
  const cards = page.locator('#compromissos li[data-kind="google"]');
  const count = async date => {
    await navigate(query(date));
    await page.locator("#compromissos").waitFor();
    assert.equal(await page.getByText("Não foi possível carregar os eventos", { exact: false }).count(), 0);
    return cards.count();
  };
  const before = [await count(first), await count(second), await count(end)];
  const event = simulate("POST", "", { start: day(first), end: day(end) });
  assert.equal(await count(first), before[0] + 1);
  assert.match(await cards.first().innerText(), /Dia inteiro/);
  assert.match(await cards.first().innerText(), /Ocupado/);
  assert.equal(await cards.locator("button").count(), 0);
  assert.equal(await count(second), before[1] + 1);
  assert.equal(await count(end), before[2]);
  console.log("Dia inteiro confirmado em 31/12 e 01/01, com 02/01 preservado.");
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 980 });
    for (const view of ["semana", "mes", "ano", "programacao", "dia"]) {
      await navigate(query(first, view, "origem=Google+Agenda"));
      await cards.first().waitFor({ state: "attached" });
      assert.ok((await cards.allTextContents()).some(t => t.includes("Dia inteiro")));
      if (process.env.AGENDA_SHOTS && ["semana", "dia"].includes(view)) {
        await page.screenshot({ path: process.env.AGENDA_SHOTS + "/agenda-" + view + "-" + width + ".png" });
      }
    }
    console.log("Cinco visualizações da Agenda em", width, "px.");
  }
  await navigate(query(first, "dia", "origem=CRM"));
  assert.equal(await cards.count(), 0);
  simulate("PATCH", event, { start: { dateTime: second + "T10:17:00-03:00" }, end: { dateTime: second + "T10:58:00-03:00" } });
  assert.equal(await count(first), before[0]);
  assert.equal(await count(second), before[1] + 1);
  assert.match((await cards.allTextContents()).join(" "), /10:17\s*–\s*10:58/);
  simulate("DELETE", event);
  assert.equal(await count(second), before[1]);
  console.log("Filtro CRM, mudança de data e remoção confirmados.");
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const tomorrow = new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10);
  simulate("POST", "", { start: day(today), end: day(tomorrow) });
  await page.setViewportSize({ width: 1440, height: 980 });
  await navigate("/meu-dia");
  const linked = page.locator('#planejamento a[href*="tipo=google"]').first();
  await linked.waitFor();
  assert.match(await linked.locator("xpath=ancestor::li[1]").innerText(), /Dia inteiro/);
  assert.ok(!(await page.content()).includes(token));
  assert.deepEqual(errors, []);
  console.log("Meu Dia com bloqueio de hoje, sem detalhes privados ou erros de página.");
} finally {
  try {
    for (const id of changes) simulate("DELETE", id);
  } finally {
    await browser.close();
  }
}
