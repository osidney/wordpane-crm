import { abrirAreaAgentes } from "./abrir-area-agentes.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { chromium } from "playwright";

const site = "http://127.0.0.1:3220";
const key = "qa-voz-" + randomUUID();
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
    { input, encoding: "utf8" },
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
    serviceWorkers: "block",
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
  const dialog = page.getByRole("dialog");
  const cards = page.getByRole("article");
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
  const count = async (n) => {
    await cards.nth(n - 1).waitFor();
    assert.equal(await cards.count(), n);
  };

  let connected = false;
  let preview;
  const voiceUrl = site + "/api/settings/ai/voice";
  await context.route("**/*", async (route) => {
    const req = route.request();
    if (new URL(req.url()).origin !== site) return route.abort();
    if (req.url() !== voiceUrl) return route.continue();
    if (req.method() === "GET")
      return route.fulfill({
        json: {
          connected,
          settings: {
            mode: "always",
            output: "audio",
            voiceId: "padrao",
            model: "modelo-local",
          },
        },
      });
    const body = req.postDataJSON();
    if (
      req.method() === "POST" &&
      body.op === "voices" &&
      body.query === "Clara"
    )
      return route.fulfill({
        json: { voices: [{ id: "clara-local", name: "Clara Brasil" }] },
      });
    if (req.method() === "POST" && body.op === "preview") {
      preview = body;
      // Amostra de silêncio PCM local, sem uso da API de síntese.
      const wav = Buffer.alloc(16044);
      wav.write("RIFF");
      wav.writeUInt32LE(16036, 4);
      wav.write("WAVEfmt ", 8);
      wav.writeUInt32LE(16, 16);
      wav.writeUInt16LE(1, 20);
      wav.writeUInt16LE(1, 22);
      wav.writeUInt32LE(8000, 24);
      wav.writeUInt32LE(16000, 28);
      wav.writeUInt16LE(2, 32);
      wav.writeUInt16LE(16, 34);
      wav.write("data", 36);
      wav.writeUInt32LE(16000, 40);
      return route.fulfill({ contentType: "audio/wav", body: wav });
    }
    return route.abort();
  });
  await page.goto(site + "/agent");
  await abrirAreaAgentes(page, "Agentes", "Biblioteca de agentes");
  await count(12);
  const search = page.getByRole("searchbox", {
    name: "Buscar agente ou habilidade",
  });
  await search.fill("inexistente-999");
  await click("Limpar filtros");
  await search.fill("secretaria virtual");
  await count(1);
  await click("Ver perfil");
  await dialog.getByText("Exemplo de conversa").waitFor();

  await click("Usar modelo", dialog);
  const company = dialog.getByPlaceholder("Nome usado no atendimento");
  await company.waitFor();
  assert.equal(await company.inputValue(), "Estúdio Aurora");

  await click("Revisar configuração");
  await click("Adicionar ao rascunho");
  await count(1);
  await click("Editar", cards.first());

  await click("Inteligência e voz", dialog);
  await dialog.getByText("ElevenLabs sem configuração na empresa.").waitFor();
  await dialog.getByText(/Para enviar áudios/).waitFor();
  await click("Permissões", dialog);
  await dialog
    .getByRole("checkbox", { name: "Responder por voz", exact: true })
    .check();
  connected = true;
  await click("Inteligência e voz", dialog);
  const mode = dialog.getByRole("combobox", {
    name: "Quando responder em áudio",
  });
  const output = dialog.getByRole("combobox", { name: "Formato da resposta" });
  const voice = dialog.getByLabel("ID da voz ElevenLabs");
  await mode.selectOption("off");
  assert.ok(await output.isDisabled());
  await mode.selectOption("incoming");
  await output.selectOption("both");
  await dialog.getByPlaceholder("Nome da voz").fill("Clara");
  await click("Buscar", dialog);
  await dialog
    .getByRole("combobox", { name: "Selecionar voz" })
    .selectOption("clara-local");
  assert.equal(await voice.inputValue(), "clara-local");
  await click("Gerar prévia", dialog);
  await dialog.locator("audio").waitFor();
  assert.equal(preview.voiceId, "clara-local");
  assert.equal(preview.model, "modelo-local");
  for (const [width, height] of [
    [1440, 1000],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await mode.evaluate((el) => el.scrollIntoView({ block: "center" }));
    await fit(main);
    await fit(dialog);
    await shot("voz-agente-" + width);
  }
  await click("Aplicar ao rascunho", dialog);
  await dialog.waitFor({ state: "hidden" });
  await click("Editar", cards.first());
  await click("Inteligência e voz", dialog);
  assert.equal(await mode.inputValue(), "incoming");
  assert.equal(await output.inputValue(), "both");
  assert.equal(await voice.inputValue(), "clara-local");
  assert.equal(
    sql(
      `select count(*) from agent_team_version where organization_id='${org}'`,
    ),
    "0",
  );
  assert.equal(
    sql(`select count(*) from message where organization_id='${org}'`),
    "0",
  );
  assert.deepEqual(errors, []);
  console.log(
    "Voz individual verificada em 1440 e 390 px com ElevenLabs simulada. Sem publicação ou mensagens.",
  );
} finally {
  sql(
    `delete from organization where id='${org}'; delete from "user" where id='${user}';`,
  );
  await Promise.race([
    browser?.close(),
    new Promise((resolve) => setTimeout(resolve, 3000).unref()),
  ]);
}
// Chrome pode manter o processo ativo após as verificações e a limpeza.
process.exit(0);
