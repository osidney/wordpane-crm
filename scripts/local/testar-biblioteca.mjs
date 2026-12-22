import { abrirAreaAgentes } from "./abrir-area-agentes.mjs";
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
  await abrirAreaAgentes(page, "Agentes", "Biblioteca de agentes");
  await count(12);
  const faces = await cards
    .locator('[style*="agent-portraits"]')
    .evaluateAll((list) => list.map((node) => node.style.backgroundImage));
  assert.equal(new Set(faces).size, 12);
  await click("Próxima");
  await count(12);
  await click("Anterior");
  await click("Favorito · Lia");
  await page.getByLabel("Exibir", { exact: true }).selectOption("stars");
  await count(1);
  await click("Limpar filtros");
  const perPage = page.getByLabel("Itens por página", { exact: true });
  await perPage.selectOption("48");
  const photos = new Set();
  for (const countOnPage of [48, 48, 13]) {
    await count(countOnPage);
    const portraits = await cards
      .locator('[style*="agent-portraits"]')
      .evaluateAll((els) => els.map((el) => el.style.backgroundImage + el.style.backgroundPosition));
    assert.equal(portraits.length, countOnPage);
    portraits.forEach((key) => photos.add(key));
    if (countOnPage === 48) await click("Próxima");
  }
  assert.equal(photos.size, 109);
  await page
    .getByLabel("Módulo de negócio", { exact: true })
    .selectOption("agro");
  await count(4);
  await page.getByLabel("Visualização", { exact: true }).selectOption("list");
  await cards.first().getByText("Augusto", { exact: true }).waitFor();
  await fit(main);
  await shot("agro-lista");
  await click("Limpar filtros");
  await page.evaluate(async () => {
    for (const slug of ["lia", "caio", "atlascomercial", "max"]) {
      const i = new Image();
      i.src = "/agent-portraits/" + slug + ".webp";
      await i.decode();
      if (i.width !== i.height || i.width < 400) throw Error("Proporção da foto");
    }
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
  await abrirAreaAgentes(page, "Equipes", "Equipes prontas");
  await count(12);
  await shot("equipes");
  await click("Próxima");
  await count(12);
  await click("Próxima");
  await count(6);
  await page
    .getByRole("searchbox", { name: "Buscar equipe" })
    .fill("barbearias");
  await count(1);
  await click("Limpar filtros");
  await count(12);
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
  assert.equal(cfg.groups.length, 1);
  assert.equal(cfg.groups[0].agents.length, 5);
  assert.equal(cfg.groups[0].name, "Equipe comercial");
  await abrirAreaAgentes(page, "Equipes", "Minhas equipes");
  await page.getByText("Equipe comercial", { exact: true }).first().waitFor();
  await fit(main);
  await shot("minhas-equipes");
  await abrirAreaAgentes(page, "Agentes", "Meus agentes");
  await count(6);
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
  await dialog.locator("select").selectOption({ index: 1 });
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
  assert.deepEqual(
    JSON.parse(
      sql(
        `select config::text from agent_team_version where organization_id='${org}' order by revision desc limit 1`,
      ),
    ),
    cfg,
  );
  await abrirAreaAgentes(page, "Agentes", "Biblioteca de agentes");
  await click("Limpar filtros");
  await count(12);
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
  await abrirAreaAgentes(page, "Equipes", "Equipes prontas");
  await fit(main);
  assert.deepEqual(errors, []);
  console.log(
    "Biblioteca validada em 1440 e 390 px, paginação, favoritos, rascunho e leitura da versão isolada sem canais reais.",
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
