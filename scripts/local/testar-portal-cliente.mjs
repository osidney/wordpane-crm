// Somente no simulador local. Os testes de código requerem Mailpit local.
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import assert from "node:assert/strict";
const site = "http://127.0.0.1:3220",
  db = "wordpane-crm-local-postgres-1";
const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8" }).trim();
assert.equal(
  docker(
    "exec",
    "wordpane-crm-local-app-1",
    "printenv",
    "WORDPANE_LOCAL_SIMULATOR",
  ),
  "1",
);
assert.equal(
  docker("exec", "wordpane-crm-local-app-1", "printenv", "APP_BASE_URL"),
  site,
);
const sql = (q) =>
  docker(
    "exec",
    db,
    "psql",
    "-U",
    "postgres",
    "wordpane",
    "-v",
    "ON_ERROR_STOP=1",
    "-Atqc",
    q,
  );
assert.equal(sql("select count(*) from organization"), "1");
const id = randomUUID(),
  org = "(select id from organization)",
  email = id + "@example.test",
  token = randomBytes(32).toString("base64url"),
  digest = createHash("sha256").update(token).digest("hex");
const b = await chromium.launch({ channel: "chrome" });
try {
  sql(`begin;
insert into contact(id,organization_id,wa_identity,name) values('${id}',${org},'${id}','Lucas Martins');
insert into customer_portal_member(organization_id,id,contact_id,email,role) values(${org},'${id}','${id}','${email}','manager');
insert into customer_portal_session(organization_id,member_id,digest,expires_at) values(${org},'${id}','${digest}',now()+interval '15 minutes');commit;`);
  const p = await b.newPage({ serviceWorkers: "block" }),
    errors = [];
  p.setDefaultTimeout(6000);
  p.on("pageerror", (e) => errors.push(p.url().split("?")[1] + " " + e.message.slice(0, 120)));
  await p.route("**/*", (r) =>
    new URL(r.request().url()).origin === site ? r.continue() : r.abort(),
  );
  await p
    .context()
    .addCookies([
      { name: "wordpane_customer_portal", value: token, url: site },
    ]);
  const go = async (path) => {
    const r = await p.goto(site + "/portal" + (path ? "?guia=" + path : ""));
    assert.equal(r.status(), 200, path);
    await p.locator("#portal-content").waitFor();
  };
  const button = (name) => p.getByRole("button", { name, exact: true });
  for (const path of [
    "",
    "pendencias",
    "agenda",
    "orcamentos",
    "propostas",
    "financeiro",
    "solicitacoes",
    "cadastro",
    "cadastro&aba=canais",
    "cadastro&aba=seguranca",
    "cursos",
  ]) {
    await go(path);
    if (path === "cursos") await p.locator(".academy").waitFor();
    for (const width of [320, 390, 1440]) {
      await p.setViewportSize({ width, height: 960 });
      await p.evaluate(() => document.fonts.ready);
      await p.waitForTimeout(250);
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        path + " overflow " + width,
      );
      if (process.env.PORTAL_SHOTS && width !== 320)
        await p.screenshot({
          path:
            process.env.PORTAL_SHOTS + "/" + (path || "home") + width + ".png",
          fullPage: false,
          mask: [p.locator("input[type=email]")],
        });
    }
    console.log("OK", path || "inicio");
  }
  await go("");
  await button("Buscar no portal").click();
  await p.getByLabel("Pesquisa", { exact: true }).fill("orcamento");
  await p
    .locator("dialog[open]")
    .getByRole("link", { name: /Orçamentos/ })
    .first()
    .click();
  await p.getByLabel("Serviço ou projeto").fill("Projeto piloto");
  await p.getByLabel("Detalhes do pedido").fill("Pedido de teste no simulador");
  await button("Solicitar orçamento").click();
  await p.waitForURL(/solicitacao=[a-f0-9-]{36}/);
  await go("orcamentos");
  await p.getByText("Projeto piloto", { exact: false }).first().waitFor();
  await p.setViewportSize({ width: 390, height: 840 });
  await button("Menu").click();
  await p.locator("dialog[open]").getByText("Minha conta").click();
  await button("Alterar foto").click();
  await p
    .locator("input[name=photo]")
    .setInputFiles("public/agent-portraits/andre.webp");
  await button("Salvar foto").click();
  await p.getByText("Foto do portal atualizada.").waitFor();
  await go("cadastro");
  await p.locator('main img[src^="data:image/webp"]').first().waitFor();
  console.log("Busca, menu, orçamento e foto OK");
  await go("cadastro&aba=canais");
  await p
    .locator("input[name=instagram]")
    .fill("https://www.instagram.com/usuario_teste/");
  await button("Salvar perfis").click();
  await p.getByText("Perfis atualizados.").waitFor();
  await go("cadastro&aba=canais");
  await p.getByText("Informado", { exact: true }).first().waitFor();
  console.log("Perfil informado OK");
  if (process.argv.includes("--mailpit")) {
    assert.equal(
      sql(
        "select count(*) from smtp_settings where enabled and host='smtp.portal.test' and port=1025",
      ),
      "1",
    );
    const box = "http://127.0.0.1:8025/api/v1/";
    const letters = async () =>
      (
        await (
          await fetch(box + "search?query=" + encodeURIComponent("to:" + email))
        ).json()
      ).messages;
    assert.equal((await letters()).length, 0);
    await go("cadastro&aba=seguranca");
    await p
      .locator("summary")
      .getByText("Criar senha")
      .or(p.locator("summary").filter({ hasText: "Criar senha" }))
      .first()
      .click();
    await button("Solicitar código para a senha").click();
    let mail;
    for (let n = 0; n < 18 && !mail; n++) {
      await p.waitForTimeout(450);
      mail = (await letters())[0];
    }
    assert(mail, "Mailpit sem código");
    const code = (
      await (await fetch(box + "message/" + mail.ID)).json()
    ).Text.match(/\b\d{6}\b/)?.[0];
    assert(code);
    const pwd = randomBytes(22).toString("hex");
    await p.locator("[name=code]").fill(code);
    await p.locator("[name=password]").fill(pwd);
    await p.locator("[name=confirm]").fill(pwd);
    const twoStep = process.argv.includes("--two-step");
    if (twoStep) await p.locator("[name=twoStep]").check();
    await button("Salvar senha").click();
    await p.getByText(/Senha salva/).waitFor();
    await p.context().clearCookies();
    await p.goto(site + "/portal");
    if (twoStep) {
      await p.locator("[name=email]").fill(email);
      await button("Receber código").click();
      await p.locator("[name=code]").waitFor();
      let second;
      for (let n = 0; n < 18 && !second; n++) {
        await p.waitForTimeout(450);
        second = (await letters()).find((entry) => entry.ID !== mail.ID);
      }
      assert(second);
      const otp = (
        await (await fetch(box + "message/" + second.ID)).json()
      ).Text.match(/\b\d{6}\b/)?.[0];
      assert(otp);
      await p.locator("[name=code]").fill(otp);
      await p.getByText("Uso verificação em duas etapas").click();
      await p.locator("[name=password]").fill(pwd);
      await button("Entrar no portal").click();
    } else {
      await button("Entrar com senha").click();
      await p.locator("[name=email]").fill(email);
      await p.locator("[name=password]").fill(pwd);
      await p
        .locator("form button[type=submit],form button:not([type])")
        .first()
        .click();
    }
    await p.locator("#portal-content").waitFor();
    console.log("Código local, criação de senha e login OK");
  }
  for (const role of ["finance", "support"]) {
    sql(
      "update customer_portal_member set role='" +
        role +
        "' where id='" +
        id +
        "'",
    );
    await go("");
    assert.equal(await p.locator("aside a[href*=orcamentos]").count(), 0);
    const path = role === "finance" ? "solicitacoes" : "financeiro";
    assert.equal(await p.locator("aside a[href*=" + path + "]").count(), 0);
    assert.equal((await p.goto(site + "/portal?guia=" + path)).status(), 404);
  }
  assert.deepEqual(errors, []);
  console.log("Isolamento financeiro e suporte OK");
} finally {
  await b.close();
  sql(
    "delete from contact where organization_id=" + org + " and id='" + id + "'",
  );
}
