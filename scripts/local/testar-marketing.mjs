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
  const wait = () => page.waitForTimeout(320);
  const captured = async (n) => {
    await wait();
    const overflow = await page.evaluate(() =>
      Array.from(
        document.querySelectorAll(
          "main, main section,main table, [role=dialog],dialog",
        ),
      )
        .filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 3)
        .map((e) => e.className),
    );
    if (overflow.length) console.log("Revisar largura", n, overflow);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 2,
      ),
      n,
    );
    await page.screenshot({ path: out + "/" + n + ".png" });
  };
  const active = () =>
    sql("select count(*) from settings_module where module='marketing'") ===
    "1";
  assert.equal(sql("select count(*) from organization"), "1");
  assert.equal(sql("select count(*) from marketing_account"), "0");
  if (!active()) {
    await go("/settings/modules");
    await button("Ativar Inteligência de Marketing").click();
    await page.waitForURL("**/settings/modules/marketing");
    assert(active());
  }
  await go("/marketing");
  await page
    .getByRole("heading", { name: "Inteligência de Marketing" })
    .waitFor();
  await captured("inicio");
  for (const provider of ["meta", "google"]) {
    const res = await ctx.request.get(
      site + "/api/marketing/" + provider + "/connect",
      { maxRedirects: 0 },
    );
    assert.equal(res.status(), 303);
    assert(res.headers().location.includes("adsError=simulator"));
  }
  const key = "wpmarketingtest" + Date.now(),
    name = "Campanha local " + Date.now();
  let created = "";
  try {
    sql(`begin;
 insert into marketing_account (organization_id,provider,account_id,name,currency,timezone,synced_at,source)
 select id,provider,acct,'Demonstração '||provider,'BRL','America/Sao_Paulo',now(),case when provider='google' then 'direct' else 'zernio' end from organization cross join (values('google','123411'),('meta','123422'),('tiktok','123433'),('linkedin','123444'),('microsoft','123455'),('amazon','123466'),('pinterest','123477'),('openai','123488'),('x','wp_marketing99')) as m(provider,acct);
 insert into marketing_daily(organization_id,provider,account_id,day,campaign_id,campaign_name,ad_id,ad_name,status,spend,clicks,impressions)
 select organization_id,provider,account_id,current_date-i,account_id||'1',case when provider='meta' then 'Exemplo de campanha com texto bastante longo para revisão responsiva' when provider='google' then '${name}' else 'Campanha '||provider end,account_id||'2','Anúncio local','ACTIVE',i%9+case when provider='google' then 8 else 1 end,i%17+1,i%89+40 from marketing_account cross join generate_series(0,62) i;
 insert into contact(id,organization_id,name,wa_identity) select '${key}',id,'Teste de marketing','5511000000999' from organization;
 insert into lead(id,organization_id,contact_id,stage_id,created_at,amount_cents,currency,ad_origin) select '${key}',organization_id,'${key}',id,now()-interval '1 day',150000,'BRL','{"utm_source":"google","utm_campaign":"1234111","utm_content":"1234112"}' from pipeline_stage where kind='won' limit 1;
 delete from funnel_notice where lead_id='${key}';
 commit;`);
    await page.setViewportSize({ width: 1280, height: 950 });
    await go("/marketing");
    await button(name).first().waitFor();
    const menu = page.getByRole("navigation", { name: "Seções de Marketing" });
    const compact = menu.locator('button[aria-haspopup="dialog"]');
    const tab = async (key, label) => {
      if (await compact.isVisible()) {
        await compact.click();
      } else {
        const group = {
          traffic:"Anúncios",funnel:"Resultados",reports:"Resultados",campaigns: "Anúncios", creatives: "Anúncios",
          web: "Site e SEO", seo: "Site e SEO",
          social: "Relacionamento", comments: "Relacionamento", mentions: "Relacionamento",
          reviews: "Relacionamento", calls: "Relacionamento",
          return: "Resultados", quality: "Resultados", conversions: "Resultados", ai: "Resultados",
        }[key];
        if (group) await menu.getByRole("button", { name: group, exact: true }).click();
      }
      await menu.getByRole("button", { name: label, exact: true }).click();
      await wait();
    };
    for (const width of [1080, 1280, 1440, 1536, 1720, 1920]) {
      await page.setViewportSize({ width, height: 960 });
      await menu.waitFor();
      await page.evaluate(() => document.fonts.ready);
      const items = await menu.getByRole("button").evaluateAll((buttons) =>
        buttons.map((button) => ({
          top: button.getBoundingClientRect().top,
          height: button.clientHeight,
          overflow: button.scrollWidth - button.clientWidth,
        })),
      );
      assert.equal(items.length, (await compact.isVisible()) ? 1 : 6);
      assert.equal(new Set(items.map((item) => item.height)).size, 1);
      assert(items.every((item) => item.overflow <= 1));
      assert.equal(new Set(items.map((item) => item.top)).size, 1);
      if (await compact.isVisible()) {
        await compact.click();
        await menu.getByRole("dialog").waitFor();
        assert.equal(await menu.getByRole("dialog").getByRole("button").count(), 19);
        await page.keyboard.press("Escape");
        await menu.getByRole("dialog").waitFor({ state: "hidden" });
      }
    }
    for (const width of [1280, 390, 320]) {
      await page.setViewportSize({ width, height: width === 1280 ? 960 : 844 });
      for (const [i, label] of [
        "Visão geral",
        "Campanhas",
        "Qualidade dos leads",
        "Gestor de IA",
        "Contas conectadas",
        "Criativos",
        "Retorno",
        "SEO",
        "Tráfego do site",
        "Redes sociais",
        "Reputação",
        "Comentários",
        "Menções",
        "Ligações",
        "Conversões","Tráfego pago","Funil e vendas","Relatórios",
      ].entries()) {
        const k = [
          "overview",
          "campaigns",
          "quality",
          "ai",
          "accounts",
          "creatives",
          "return",
          "seo",
          "web",
          "social",
          "reviews",
          "comments",
          "mentions",
          "calls",
          "conversions","traffic","funnel","reports",
        ][i];
        await tab(k, label);
        if (k === "web" || k === "seo") {
          await button("Consultar chaves salvas").first().click();
          await button("Analisar com IA").first().click();
          await button("Confirmar análise").first().click();
          await page
            .getByText(/Simulação local por regras/)
            .first()
            .waitFor();
        }
        if(k==="traffic"){
          assert.equal(await page.locator('b[title*="leads"]').count(),42);
          for(const mode of ["3","4","5","2"])await page.getByLabel("Gráfico",{exact:true}).first().selectOption(mode);
        }
        if(k==="funnel")await page.getByText("Ticket médio",{exact:true}).waitFor();
        if(k==="reports" && width===1280){
          const download=page.waitForEvent("download");
          await button("Exportar CSV").click();
          assert((await download).suggestedFilename().startsWith("campanhas-"));
        }
        if (k === "return" && width === 1280) {
          await button("Revisar exportação").click();
          const download = page.waitForEvent("download");
          await button("Confirmar e baixar CSV").click();
          assert((await download).suggestedFilename().endsWith(".csv"));
        }
        if (k === "social") {
          await page
            .getByText("Nova publicação", { exact: true })
            .first()
            .waitFor();
          if (width === 1280) {
            await page
              .getByText(/Empresa Exemplo/)
              .first()
              .click();
            await page.locator("#wp-social-caption").fill(key);
            await button("Salvar rascunho e revisar").first().click();
            await button("Simular aprovação").first().click();
            await page
              .getByText(/Simulação concluída. Nenhuma publicação/)
              .first()
              .waitFor();
            await wait();
          }
        }
        if (["comments", "reviews", "mentions"].includes(k)) {
          await button("Consultar chaves salvas").first().click();
          await wait();
          if (k === "comments") {
            await page
              .getByText(/Lançamento/)
              .first()
              .click();
            await wait();
          }
        }
        if (k === "calls") {
          await button("Simular ligação").first().click();
          await button("Confirmar simulação").first().click();
          await wait();
        }
        if (k === "conversions") {
          if (width === 1280) {
            await button("Revisar conversão").first().click();
            await page
              .getByPlaceholder("Código do registro de consentimento")
              .fill("simulacao-local");
            assert(await button("Simular envio").isDisabled());
            await page
              .getByRole("dialog")
              .locator("input[type=checkbox]")
              .check();
            await button("Simular envio").click();
          }
          await page
            .getByText("Simulação concluída", { exact: true })
            .first()
            .waitFor();
        }
        await captured(k + "-" + width);
        if (k === "accounts") {
          await button("Conectar conta").click();
          await button("Usar Zernio").waitFor();
          await captured("conectar-" + width);
          await page.keyboard.press("Escape");
          await wait();
        }
        if (i === 1) {
          await button(name).first().click();
          await page
            .getByText("Anúncios e criativos", { exact: true })
            .first()
            .waitFor();
          await captured("detalhe-" + width);
        }
        if (i === 0 && width !== 1280) {
          await button("Relatórios").first().click();
          await button("Relatórios").last().click();
          await page.locator("dialog").waitFor();
          await captured("relatorios-" + width);
          await page.keyboard.press("Escape");
        }
      }
      console.log("18 seções e detalhe de campanha verificados", width);
    }
    await page.setViewportSize({ width: 1280, height: 960 });
    await tab("overview", "Visão geral");
    const account = page
      .getByLabel("Conta de anúncios", { exact: true })
      .first();
    await account.selectOption("x:wp_marketing99");
    await page.waitForURL("**/marketing?*account=wp_marketing99");
    await wait();
    assert.equal(await account.inputValue(), "x:wp_marketing99");
    assert.equal(await button(name).count(), 0);
    await go("/marketing");
    await button(name).first().waitFor();
    console.log("Filtro de conta X Ads OK");
    await page.getByLabel("Período", { exact: true }).first().selectOption("7");
    await page.waitForURL("**/marketing?days=7*");
    await wait();
    await button("Perguntar à IA").first().click();
    await button("Autorizar e analisar").click();
    await page
      .getByText(/Simulador local/)
      .first()
      .waitFor();
    const opportunity = page
      .locator("p")
      .filter({ hasText: name + " tem o maior retorno" });
    const prepare = opportunity
      .locator("..")
      .getByRole("button", { name: "Preparar tarefa" });
    await prepare.first().click();
    await button("Criar tarefa").click();
    await page.getByText("Tarefa criada", { exact: true }).first().waitFor();
    assert.equal(
      sql(
        `select count(*) from crm_task where title like '${name} tem o maior retorno%'`,
      ),
      "1",
    );
    console.log("Criação confirmada de tarefa OK");
    await button("Relatórios").first().click();
    await button("Relatórios").last().click();
    await button("Gerar PDF dos últimos 7 dias").click();
    await page.getByText("PDF gerado.", { exact: false }).first().waitFor();
    const item = page.getByRole("link", { name: "Abrir PDF" }).first();
    const href = await item.getAttribute("href");
    created = href.split("/").at(-1);
    assert.match(created, /^[0-9a-f-]{36}$/);
    const anon = await browser.newContext();
    assert.equal((await anon.request.get(site + href)).status(), 404);
    const pdf = await ctx.request.get(site + href);
    assert.equal(pdf.status(), 200);
    const { writeFileSync } = await import("node:fs");
    writeFileSync(out + "/relatorio-exemplo.pdf", await pdf.body());
    assert((await pdf.body()).toString("ascii", 0, 4) === "%PDF");
    await button("Gerar link de 7 dias").first().click();
    const link = await page.getByLabel("Link privado").inputValue();
    assert.equal((await anon.request.get(link)).status(), 200);
    await button("Revogar link").first().click();
    await page.getByText("Link revogado.", { exact: true }).waitFor();
    assert.equal((await anon.request.get(link)).status(), 404);
    console.log(
      "Período, IA local, PDF, isolamento, compartilhamento e revogação OK",
    );
    await go("/meu-dia");
    await page
      .getByText(/Marketing de ontem/)
      .first()
      .waitFor();
    await go("/contacts?contato=" + key);
    await page
      .getByText("Origem · Google Ads", { exact: true })
      .first()
      .waitFor();
    await captured("origem");
    console.log("Ficha de contato OK");
    await go("/inbox");
    await page.getByRole("button",{name:/^Filtrar/}).first().click();
    const filters = page.getByRole("dialog", { name: "Filtros da caixa de entrada" });
    await filters.waitFor();
    assert.doesNotMatch(await filters.innerText(), /Comentários do Instagram|Redes, avaliações e ligações/);
    const interaction = filters.getByRole("combobox", { name: /Tipo de interação/ });
    await interaction.selectOption("reviews");
    await captured("inbox");
    await filters.getByRole("button", { name: "Limpar", exact: true }).click();
    assert.equal(await interaction.inputValue(), "all");
    await button("Ver conversas").click();
    await filters.waitFor({ state: "hidden" });
    await go("/settings/api?aba=conexoes");
    await button("Simular ligação").first().waitFor();
    await captured("settings");
    assert.deepEqual(errors, []);
    console.log("Meu dia OK");
  } catch (e) {
    await page.screenshot({ path: out + "/falha.png" });
    console.log(
      (
        await page
          .locator("main")
          .innerText()
          .catch(() => "")
      ).slice(-1100),
    );
    throw e;
  } finally {
    sql(`begin;
 delete from marketing_social_post where simulation and document->>'caption'='${key}';
 delete from crm_task where title like '${name} tem o maior retorno%' and description like 'Marketing · %';
 delete from marketing_report where snapshot->'campaigns' @> '[{"name":"${name}"}]'::jsonb;
 delete from lead where id='${key}';
 delete from contact where id='${key}';
 delete from marketing_account where account_id in ('123411','123422','123433','123444','123455','123466','123477','123488','wp_marketing99') and name like 'Demonstração %';
 commit;`);
  }
} finally {
  await browser.close();
}
