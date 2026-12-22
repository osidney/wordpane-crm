import { abrirAreaAgentes } from "./abrir-area-agentes.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { chromium } from "playwright";

const site = "http://127.0.0.1:3220";
const key = "qa-teams-" + randomUUID();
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
    viewport: { width: 1440, height: 1000 },
  });
  await context.addCookies(
    raw.map((line) => {
      const [name, ...value] = line.split(";", 1)[0].split("=");
      return { name, value: value.join("="), url: site };
    }),
  );
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const button = (name, within = page) =>
    within.getByRole("button", { name, exact: true });
  const click = async (name, within) => button(name, within).click();
  const dialog = page.getByRole("dialog");
  const create = async (name, person, destination) => {
    await click("Criar equipe");
    await dialog.getByLabel("Nome da equipe").fill(name);
    await click("Continuar", dialog);
    await click("Criar agente do zero", dialog);
    const editor = page.getByRole("dialog", {
      name: "Novo agente",
      exact: true,
    });
    await editor.getByLabel("Nome", { exact: true }).fill(person);
    await editor.getByLabel("Especialidade").fill("Atendimento");
    await click("Aplicar ao rascunho", editor);
    await click("Continuar", dialog);
    assert.equal(await dialog.getByLabel("Canal inicial").inputValue(), "test");
    await click("Continuar", dialog);
    await button("Nova regra", dialog).waitFor();
    await click("Continuar", dialog);
    if (destination) {
      await dialog
        .getByRole("combobox", { name: "Origem", exact: true })
        .selectOption({ label: person });
      await dialog
        .getByLabel("Equipe de destino")
        .selectOption({ label: destination });
      await dialog.getByLabel("Palavras ou frases").fill("preço");
      await click("Adicionar transferência", dialog);
    }
    await click("Continuar", dialog);
    await click("Aplicar ao rascunho", dialog);
    await dialog.waitFor({ state: "hidden" });
  };
  await page.goto(site + "/agent");
  await abrirAreaAgentes(page, "Equipes", "Minhas equipes");
  await create("Comercial", "Dora");
  await create("Recepção", "Bia", "Comercial");
  await click(
    "Salvar modelo",
    page
      .locator("div")
      .filter({ has: page.getByText("Comercial", { exact: true }) })
      .filter({ has: button("Salvar modelo") })
      .last(),
  );
  await click("Biblioteca privada (1)");
  await click("Usar modelo");
  await click("Continuar", dialog);
  await dialog.getByText("Dora 2", { exact: true }).waitFor();
  await click("Cancelar", dialog);
  await click("Publicar alterações");
  await click("Confirmar publicação", dialog);
  await page.getByText("Configuração publicada.", { exact: true }).waitFor();
  await page.reload();
  await abrirAreaAgentes(page, "", "Laboratório");
  await page
    .getByRole("combobox", { name: "Conexão", exact: true })
    .selectOption("test");
  await page
    .getByRole("combobox", { name: "Agente anterior", exact: true })
    .selectOption({ label: "Bia" });
  await page.getByLabel("Mensagem do cliente").fill("preço");
  await page.getByRole("heading", { name: "Dora", exact: true }).waitFor();
  await page.getByText("Bia → Dora · Com aprovação", { exact: true }).waitFor();
  const cfg = JSON.parse(
    sql(
      `select config::text from agent_team_version where organization_id='${org}' order by revision desc limit 1`,
    ),
  );
  assert.equal(cfg.enabled, false);
  assert.equal(cfg.groups.length, 2);
  assert.equal(cfg.library.length, 1);
  assert.equal(cfg.links[0].targetGroup, cfg.groups[0].id);
  assert.equal(
    sql(`select count(*) from message where organization_id='${org}'`),
    "0",
  );
  assert.deepEqual(errors, []);
  console.log(
    "Equipes manuais, biblioteca privada e prévia de transferência validadas. Central desligada. Nenhum envio.",
  );
} finally {
  await browser?.close();
  sql(
    `delete from organization where id='${org}'; delete from "user" where id='${user}';`,
  );
}
