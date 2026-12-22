// Apenas para o seed local com um único integrante.
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
const docker = (...args) =>
  execFileSync("docker", ["exec", ...args], { encoding: "utf8" }).trim();
const sql = (q) =>
  docker(
    "wordpane-crm-local-postgres-1",
    "psql",
    "-U",
    "postgres",
    "wordpane",
    "-v",
    "ON_ERROR_STOP=1",
    "-Atc",
    q,
  );
if (
  docker("wordpane-crm-local-app-1", "printenv", "WORDPANE_LOCAL_SIMULATOR") !==
    "1" ||
  sql("select count(*) from member") !== "1"
)
  throw Error("Use apenas a demonstração local");
const out = process.env.MARKETING_DIR || "/tmp/marketing";
mkdirSync(out, { recursive: true });
import assert from "node:assert/strict";
import { chromium } from "playwright";
const errors = [];
const site = "http://127.0.0.1:3220",
  login = await fetch(site + "/api/auth/sign-in/email", {
    method: "POST",
    headers: { origin: site, "content-type": "application/json" },
    body: JSON.stringify({
      email: process.env.LOCAL_ADMIN_EMAIL,
      password: process.env.LOCAL_ADMIN_PASSWORD,
    }),
  });
assert.equal(login.status, 200);
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const ctx = await browser.newContext({
    serviceWorkers: "block",
    viewport: { width: 1720, height: 1000 },
  });
  await ctx.addCookies(
    login.headers.getSetCookie().map((l) => {
      let [name, ...v] = l.split(";")[0].split("=");
      return { name, value: v.join("="), url: site };
    }),
  );
  await ctx.route("**/*", (r) =>
    new URL(r.request().url()).origin === site ? r.continue() : r.abort(),
  );
  const page = await ctx.newPage();

  page.setDefaultTimeout(5500);
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(14000);
  const go = async (path) => {
    await page.goto(site + path, {
      waitUntil: "domcontentloaded",
      timeout: 35000,
    });
    await page.waitForTimeout(850);
  };
  const button = (name) => page.getByRole("button", { name, exact: true });
  const shot = async (key) => {
    await page.waitForTimeout(450);
    if (await button("Fechar aviso").first().isVisible())
      await button("Fechar aviso").first().click();
    await page.screenshot({ path: out + "/" + key + ".png" });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      key,
    );
  };
  const list = page.locator("[data-lista-chats]");
  const filter = page.getByRole("button", { name: /^Filtrar/ }).first();
  const option = page
    .locator("select")
    .filter({ has: page.locator('option[value="groups"]') });
  let update = false, closed = false;
  await page.route("**/api/inbox/archive", async (r) => {
    const body = r.request().postDataJSON();
    assert.equal(body.conversationId, "qagroup");
    closed = body.archived;
    await r.fulfill({json:{archived:closed}});
  });
  const name =
    "Grupo do projeto local São Paulo - cronograma de reuniões da equipe";
  const group = list
    .getByRole("button", { name: /Grupo do projeto local/ })
    .first();
  const other = list
    .getByRole("button", { name: /Conversa individual QA/ })
    .first();
  const query = page.getByPlaceholder(/^Buscar (conversas|grupos)/).first();
  await page.addInitScript(() => {
    window.EventSource = class extends EventTarget {
      constructor() {
        super();
        window.fakeEvents = this;
      }
      close() {}
    };
  });
  await page.route("**/api/conversations?*", async (r) => {
    const res = await r.fetch(),
      data = await res.json();
    const base = data.conversations.find(
      (t) =>
        !t.group &&
        t.channel === "whatsapp" &&
        !t.archived &&
        !t.postponedUntil,
    );
    assert.ok(base);
    const make = (id, group, name, at) => ({
      ...base,
      id,
      contact: { ...base.contact, id, name },
      group,
      archived: group && closed,
      preview:
        group && update ? "Nova mensagem do participante" : "Mensagem inicial",
      pinnedAt: null,
      unreadCount: group ? 3 : 0,
      lastMessageAt: new Date(at).toISOString(),
    });
    await r.fulfill({
      json: {
        conversations: [
          make("qagroup", true, name, Date.now() + (update ? 5000 : -5000)),
          make("qaperson", false, "Conversa individual QA", Date.now()),
        ],
      },
    });
  });
  await page.route("**/api/conversations/qagroup**", (r) =>
    r.fulfill({
      json: { messages: [], notas: [], eventos: [], participants: [] },
    }),
  );
  const scopes = [];
  await page.route("**/api/conversations/search-messages?*", (r) => {
    scopes.push(new URL(r.request().url()).searchParams.get("scope"));
    return r.fulfill({ json: { resultados: [] } });
  });
  page.setDefaultTimeout(6500);
  for (const width of [1440, 390, 320]) {
    update = false;
    await page.setViewportSize({ width, height: 900 });
    await go("/inbox");
    await group.waitFor();
    await other.waitFor();
    const order = async () =>
      (await list.innerText()).indexOf(name) <
      (await list.innerText()).indexOf("Conversa individual QA");
    assert.equal(await order(), false);
    update = true;
    await page.evaluate(() =>
      window.fakeEvents.dispatchEvent(
        new MessageEvent("message.new", {
          data: JSON.stringify({
            conversationId: "qagroup",
            group: true,
            message: { id: "qa", direction: "in" },
          }),
        }),
      ),
    );
    await group.getByText("Nova mensagem do participante").waitFor();
    assert.equal(await order(), true);
    await shot("grupos-" + width);
    await page.locator('[data-pestana-count="unread"]').click();
    await group.waitFor();
    await other.waitFor({ state: "hidden" });
    await page.locator('[data-pestana-count="all"]').click();
    await query.fill("projeto local");
    await page.waitForTimeout(550);
    assert.equal(scopes.at(-1), null);
    await query.fill("");
    await filter.click();
    await option.selectOption("groups");
    await button("Ver conversas").click();
    await group.waitFor();
    await other.waitFor({ state: "hidden" });
    await query.fill("projeto local");
    await page.waitForTimeout(550);
    assert.equal(scopes.at(-1), "groups");
    await query.fill("");
    await page.locator('[data-pestana-count="all"]').click();
    if (width === 1440) {
      await group.click();
      await page.waitForTimeout(500);
      await other.waitFor();
      assert.equal(await group.getAttribute("aria-current"), "true");
      await shot("detalhes-grupo");
      await button("Fechar conversa").first().click();
      await group.waitFor({ state: "hidden" });
      assert.equal(closed,true);
      await other.waitFor();
      closed = false;
      await page.evaluate(() => window.fakeEvents.dispatchEvent(
        new MessageEvent("message.new", {data:JSON.stringify({conversationId:"qagroup",group:true,message:{id:"qa2",direction:"in"}})})
      ));
      await group.waitFor();
    }
    console.log("Grupo, ordem SSE, Não lidas, Todas, filtro e busca", width);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
