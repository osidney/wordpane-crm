import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { chromium } from "playwright";

const site = "http://127.0.0.1:3220";
const key = "qa-library-" + randomUUID();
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
  await page.goto(site + "/agent");
  await click("Novo agente");
  await dialog.getByText("Criar do zero").click();
  await click("Cancelar", dialog);
  await click("Biblioteca de agentes");
  await count(20);
  const faces = await cards
    .locator('[style*="agent-portraits"]')
    .evaluateAll((list) => list.map((node) => node.style.backgroundPosition));
  assert.equal(new Set(faces).size, 20);
  await page.evaluate(async () => {
    const i = new Image();
    i.src = "/agent-portraits.webp";
    await i.decode();
  });
  await fit(main);
  await shot("biblioteca");
  await click("Financeiro");
  await count(3);
  await click("Todos");
  const search = page.getByRole("searchbox", {
    name: "Buscar agente ou habilidade",
  });
  await search.fill("inexistente-999");
  await click("Limpar filtros");
  await search.fill("secretaria virtual");
  await count(1);
  await click("Ver perfil");
  await dialog.getByText("Exemplo de conversa").waitFor();
  await shot("clara");
  await click("Usar modelo", dialog);
  const company = dialog.getByPlaceholder("Nome usado no atendimento");
  await company.waitFor();
  assert.equal(await company.inputValue(), "Estúdio Aurora");
  await shot("instalacao");
  await click("Revisar configuração");
  await click("Adicionar ao rascunho");
  await count(1);
  await click("Editar", cards.first());
  await click("Remover foto");
  await click("Restaurar retrato");
  await click("Permissões", dialog);
  assert.equal(
    await dialog.getByLabel("Antecedência mínima em horas").inputValue(),
    "48",
  );
  await click("Aplicar ao rascunho");
  await click("Testar Clara no Laboratório");
  await count(7);
  await shot("laboratorio");
  await click("Agentes");
  await click("Equipes prontas");
  await count(6);
  await shot("equipes");
  await click("Ver fluxo", cards.first());
  await dialog.locator("summary").first().click();
  await click("Usar equipe", dialog);
  await click("Revisar configuração");
  await click("Adicionar ao rascunho");
  await count(6);
  assert.equal(
    sql(
      `select count(*) from agent_team_version where organization_id='${org}'`,
    ),
    "0",
  );
  // Gravação isolada só na organização fictícia, central desativada.
  await click("Publicar alterações");
  await click("Confirmar publicação", dialog);
  await page.getByText("Configuração publicada.", { exact: true }).waitFor();
  await dialog.waitFor({ state: "hidden" });
  await page.reload();
  await count(6);
  const cfg = JSON.parse(
    sql(
      `select config::text from agent_team_version where organization_id='${org}' order by revision desc limit 1`,
    ),
  );
  assert.equal(cfg.enabled, false);
  assert.equal(cfg.agents.length, 6);
  assert.ok(cfg.rules.every((r) => r.channel === "test"));
  assert.ok(
    cfg.agents.every((a) => a.policy.template && !a.policy.automatic.length),
  );
  assert.ok(cfg.links.length >= 5);
  assert.equal(
    sql(`select count(*) from message where organization_id='${org}'`),
    "0",
  );
  const first = cards.first();
  await click("Pausar", first);
  await first.getByText("Pausado", { exact: true }).waitFor();
  await click("Ativar", first);
  await first.getByText("Disponível", { exact: true }).waitFor();
  await click("Duplicar", first);
  await count(7);
  await cards.last().getByText("Pausado", { exact: true }).waitFor();
  await click("Remover", cards.last());
  await click("Cancelar", dialog);
  await count(7);
  await click("Remover", cards.last());
  await click("Remover do rascunho", dialog);
  await count(6);
  await first.scrollIntoViewIfNeeded();
  await shot("agentes");
  await click("Remover", first);
  await dialog.locator("select").selectOption({index: 1});
  await dialog.locator("summary").first().click();
  await shot("substituir");
  await click("Remover do rascunho", dialog);
  await count(5);
  await click("Descartar");
  await count(6);
  await page.setViewportSize({ width: 390, height: 844 });
  await fit(first);
  await click("Remover", first);
  await fit(dialog);
  await shot("remover-celular");
  await click("Remover do rascunho", dialog);
  await count(5);
  await click("Descartar");
  await count(6);
  assert.deepEqual(JSON.parse(sql(
    `select config::text from agent_team_version where organization_id='${org}' order by revision desc limit 1`,
  )), cfg);
  await click("Biblioteca de agentes");
  await count(20);
  await fit(main);
  await cards.first().scrollIntoViewIfNeeded();
  await shot("celular");
  await click("Usar modelo", cards.first());
  await company.waitFor();
  await fit(dialog);
  await shot("instalacao-celular");
  await click("Revisar configuração");
  await fit(dialog);
  await click("Voltar", dialog);
  await click("Cancelar", dialog);
  await click("Equipes prontas");
  await fit(main);
  assert.deepEqual(errors, []);
  console.log(
    "Biblioteca validada em 1440 e 390 px, 20 retratos, 6 equipes, rascunho e leitura da versão isolada sem canais reais.",
  );
} finally {
  await browser?.close();
  sql(
    `delete from organization where id='${org}'; delete from "user" where id='${user}';`,
  );
}
