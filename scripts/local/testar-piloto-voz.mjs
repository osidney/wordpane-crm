import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID, createHmac } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { chromium } from "playwright";

const site = "http://127.0.0.1:3220";
const company = randomUUID();
const key = "qa-piloto-" + randomUUID();
const org = key + "-org",
  user = key + "-user",
  owner = key + "-member";
const email = key + "@example.test",
  password = randomUUID();
const sql = (input) =>
  execFileSync(
    "docker",
    [
      "compose",
      "--env-file",
      process.argv[2] ?? ".env.local-test",
      "-f",
      "docker-compose.local.yml",
      "exec",
      "-T",
      "postgres",
      "psql",
      "-qXAt",
      "-v",
      "ON_ERROR_STOP=1",
      "-U",
      "postgres",
      "-d",
      "wordpane",
    ],
    { input, encoding: "utf8", timeout: 15000 },
  ).trim();

const cookieHeaders = (cookie) => ({
  origin: site,
  cookie,
  "content-type": "application/json",
});
const passwordHash = await hashPassword(password);
let browser;
try {
  sql(`
    begin;
    insert into organization(id,name,slug) values('${org}','Estúdio Aurora','${org}');
    insert into "user"(id,email,name,email_verified) values('${user}','${email}','Responsável de demonstração',true);
    insert into account(id,account_id,provider_id,user_id,password)
      values('${key}','${user}','credential','${user}','${passwordHash}');
    insert into member(id,organization_id,user_id,role) values('${owner}','${org}','${user}','owner');
    insert into settings_module(organization_id,module) values('${org}','tasks'),('${org}','prospecting');
    insert into prospect_company(id,organization_id,name,phone,email) values('${company}','${org}','Exemplo Comercial','15550100101','ana@example.test');
    insert into contact(id,organization_id,name,wa_identity,phone) values('${key}','${org}','Cliente fictício','${key}','15550100101');
    insert into conversation(id,organization_id,contact_id,assignee_id,last_message_at) values('${key}','${org}','${key}','${owner}',now());
    commit;`);
  const login = await fetch(site + "/api/auth/sign-in/email", {
    method: "POST",
    headers: cookieHeaders(""),
    body: JSON.stringify({ email, password }),
  });
  assert.equal(login.status, 200, "Login do responsável de teste");
  const raw = login.headers.getSetCookie();
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  await context.addCookies(
    raw.map((line) => {
      const [name, ...value] = line.split(";", 1)[0].split("=");
      return { name, value: value.join("="), url: site };
    }),
  );
  const page = await context.newPage();
  page.setDefaultTimeout(25000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const button = (name, within = page) =>
    within.getByRole("button", { name, exact: true });
  const click = async (name, within) => button(name, within).click();

  const shot = async (name) => {
    await page.waitForTimeout(350);
    if (process.env.CATALOG_SCREENSHOTS)
      await page.screenshot({
        path: process.env.CATALOG_SCREENSHOTS + "/" + name + ".png",
      });
  };
  const fit = async (area) => {
    const overflow = await area.evaluate(
      (el) => el.scrollWidth - el.clientWidth,
    );
    assert.ok(overflow < 2, "Excesso de largura de " + overflow + "px");
  };
  const main = page.getByRole("main").last();

  await page.route("https://gravatar.com/**", (route) => route.abort());
  const api = site + "/api/settings/agent-calls";
  const post = async (data) =>
    context.request.post(api, { headers: { origin: site }, data });
  assert.ok(
    (await post({ op: "create", name: "Lia", agent: "agent_test" })).ok(),
  );
  const [{ id }] = await (await context.request.get(api)).json();
  const secret = randomUUID();
  assert.ok((await post({ op: "toggle", id, enabled: true, secret })).ok());
  const t = Math.floor(Date.now() / 1000);
  const body = JSON.stringify({
    type: "post_call_transcription",
    event_timestamp: t,
    data: {
      agent_id: "agent_test",
      conversation_id: "conv_local",
      metadata: {
        phone_call: { direction: "outbound", external_number: "+15550100101" },
      },
      analysis: {
        transcript_summary: "Cliente interessado em hospedagem",
        data_collection_results: {
          proxima_acao: { value: "Revisar proposta fictícia" },
        },
      },
      transcript: [
        { role: "user", message: "Qual é o valor?", time_in_call_secs: 1 },
      ],
    },
  });
  const webhook = await fetch(site + "/api/webhooks/elevenlabs/" + id, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "elevenlabs-signature":
        "t=" +
        t +
        ",v0=" +
        createHmac("sha256", secret)
          .update(t + "." + body)
          .digest("hex"),
    },
    body,
  });
  assert.equal(webhook.status, 200);
  await page.goto(site + "/settings/api?aba=conexoes");
  await page.getByText("Ligação de teste · Desabilitada").click();
  assert.equal(await button("Ligar para o número de teste").count(), 0);
  await shot("piloto-voz");
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    await page.goto(
      site +
        "/tarefas?nova=1&tipo=conversation&origem=" +
        key +
        "&ligacao=conv_local",
    );

    await page.waitForFunction(() =>
      Array.from(document.querySelectorAll("input")).some(
        (el) => el.value === "Revisar proposta fictícia",
      ),
    );
    await fit(main);
    await shot("tarefa-ligacao-" + width);
    await page.goto(site + "/prospeccao?empresa=" + company);
    await click(width === 1440 ? "Planejar cadência" : "Revisar cadência");
    const dialog = page.getByRole("dialog").last();
    if (width === 1440) {
      for (const channel of ["WhatsApp", "E-mail", "Ligação"]) {
        await click(channel, dialog);
        await dialog
          .getByPlaceholder("Ex. Revisar interesse na proposta")
          .last()
          .fill("Avaliar retorno por " + channel);
      }
    }
    assert.equal(
      await dialog
        .getByPlaceholder("Ex. Revisar interesse na proposta")
        .count(),
      3,
    );
    await fit(dialog);
    await fit(dialog.locator("form"));
    assert.ok(
      await dialog.locator("header button").evaluate((b) => b.offsetWidth < 60),
    );
    await dialog
      .locator("form")
      .evaluate((f) => (f.parentElement.scrollTop = 0));
    await shot("cadencia-" + width);
    if (width === 1440) {
      const saved = page.waitForResponse(
        (r) => r.url().endsWith("/cadence") && r.request().method() === "PATCH",
      );
      await click("Salvar plano", dialog);
      assert.equal((await saved).status(), 200);
    }
  }
  assert.deepEqual(errors, []);
  console.log("Pós-chamada, tarefa, cadência e recarga OK");
} finally {
  await Promise.race([
    browser?.close(),
    new Promise((resolve) => setTimeout(resolve, 3000).unref()),
  ]);
  sql(
    `delete from organization where id='${org}';delete from "user" where id='${user}';`,
  );
}
// O canal do Chrome pode continuar aberto após o encerramento do navegador.
// Só saímos com sucesso se todas as asserções e a limpeza terminaram.
process.exit(0);
