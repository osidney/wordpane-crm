// Apenas para o seed local com um único integrante.
import { execFileSync } from "node:child_process";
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
  sql("select count(*) from member") !== "1" ||
  sql("select count(*) from organization") !== "1"
)
  throw Error("Use apenas a demonstração local");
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
const id = "qa-picker-" + crypto.randomUUID();
try {
  assert.equal(sql("select count(*) from instagram_credentials"), "0");
  // Fixture local descartável. O token fictício nunca é utilizado pelo navegador.
  const token = JSON.parse(
    docker(
      "wordpane-crm-local-app-1",
      "node",
      "-e",
      `
 const c=require("node:crypto"), iv=c.randomBytes(12);
 const enc=c.createCipheriv("aes-256-gcm",Buffer.from(process.env.ENCRYPTION_KEY,"base64"),iv);
 const value=Buffer.concat([enc.update("local-demo-only"),enc.final()]);
 console.log(JSON.stringify([value,iv,enc.getAuthTag()].map(v=>v.toString("base64"))))`,
    ),
  );
  sql(`insert into instagram_credentials(id,organization_id,source,ig_user_id,account_ref,username,token_cipher,token_iv,token_tag)
 select '${id}',id,'zernio','123456','${id}','demo_local','${token[0]}','${token[1]}','${token[2]}' from organization`);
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
  const btn = (name) => page.getByRole("button", { name, exact: true });
  page.on("console", (m) => {
    if (m.type() === "error" && m.text().includes("not focusable"))
      errors.push(m.text());
  });
  page.setDefaultTimeout(14000);
  const pics = ["elisa", "beatriz", "camila", "alice", "aline", "bianca"];
  const posts = pics.map((pic, i) => ({
    id: String(i + 123),
    thumbnail: "/agent-portraits/" + pic + ".webp",
    kind: "post",
    publishedAt: new Date(Date.now() - i * 86400000).toISOString(),
    caption: [
      "Bastidores da coleção",
      "Encontro de verão",
      "Catálogo de bordados",
      "Curso de costura",
      "Oficina criativa",
      "Arte e acessórios",
    ][i],
    commentCount: i < 2 ? 15 : 0,
  }));
  await page.route("**/api/settings/instagram-automations*", (r) => {
    assert.equal(r.request().method(), "GET");
    return r.fulfill({ json: { posts, next: null } });
  });
  const stage = sql(
    "select id||'|'||funnel_id from pipeline_stage where kind='open' order by position limit 1",
  ).split("|");
  const key = "zernio:" + id;
  await page.goto(site + "/automacoes-instagram?guia=resultados");
  await page
    .getByText("Os resultados aparecem quando uma automação é executada.")
    .waitFor();
  console.log("Sem atividade OK");
  for (const [i, name] of [
    "Catálogo de bordados",
    "Lançamento de verão",
  ].entries()) {
    const values = JSON.stringify({
      name,
      postId: String(123 + i),
      keywords: ["quero"],
      match: "exact",
      privateText: "Olá!",
      publicText: "Confira seu Direct.",
      repeat: "once",
      funnelId: stage[1],
      entryStageId: stage[0],
      fromStageId: null,
      continuation: null,
    });
    sql(`insert into instagram_automation (organization_id,connection_key,name,post_id,settings,active_since) select id,'${key}','${name}','${123 + i}','${values}'::jsonb,now() from organization;
    insert into instagram_automation_event(organization_id,connection_key,automation_id,kind,post_id,external_id,person_id,person_username,person_photo_url,text,received_at,direct_sent_at,direct_recipient_id,state,public_status,public_reply_origin,public_reply_text)
    select a.organization_id,a.connection_key,a.id,'comment',a.post_id,'${id}-${i}-'||n,'${id}-${i}-'||n,
      (array['laura.martins','camila.freitas','beatriz.souza','joana.silva','mariana.lima','ana.costa'])[1+mod(2*n+${i},6)],
      '/agent-portraits/'||(array['elisa','beatriz','camila','alice','aline','bianca'])[1+mod(2*n+${i},6)]||'.webp',
      (array['Eu quero! Como faço para receber o catálogo?','Verão 😍','Tem outros tamanhos?','Adorei a coleção!','Qual o prazo de entrega?','Pode mandar o guia em PDF?'])[1+mod(2*n+${i},6)],
      now()-(n*n%29)*interval '1 day'-${i}*interval '15 minutes',
      case when n%3<>0 then now()-(n*n%29)*interval '1 day' end,
      case when n%3<>0 then '${id}-${i}-'||n end,
      'completed',case when (n+${i})%3<>0 then 'sent' end,
      case (n+${i})%3 when 1 then 'automation' when 2 then 'instagram' end,
      case (n+${i})%3 when 1 then 'Confira os detalhes no seu Direct! 💚' when 2 then 'Oi! Posso te ajudar a escolher o melhor tamanho.' end
    from instagram_automation a cross join generate_series(0,14) n where a.connection_key='${key}' and a.post_id='${123 + i}'`);
  }
  sql(`insert into contact(id,organization_id,channel,name,wa_identity)
  select 'ct_'||person_id,organization_id,'instagram',person_username,'ig:'||person_id
  from instagram_automation_event where connection_key='${key}';
  insert into conversation(id,organization_id,contact_id,channel,last_inbound_at)
  select 'cv_'||person_id,organization_id,'ct_'||person_id,'instagram',received_at
  from instagram_automation_event where connection_key='${key}';
  insert into message(id,organization_id,conversation_id,direction,text,created_at)
  select gen_random_uuid()::text,organization_id,'cv_'||person_id,'in','Tenho interesse!',direct_sent_at+interval '1 minute'
  from instagram_automation_event where connection_key='${key}' and direct_sent_at is not null and
  ((post_id='123' and person_id~'-(1|2|4|5|7)$') or (post_id='124' and person_id~'-(1|4)$'));`);
  for (const width of [1440, 390, 320, 1280]) {
    await page.setViewportSize({ width, height: width < 600 ? 1730 : 1510 });
    for (const tab of ["comentarios", "resultados"]) {
      const res = await page.goto(site + "/automacoes-instagram?guia=" + tab, {
        waitUntil: "domcontentloaded",
      });
      assert.equal(res.status(), 200);
      await page
        .getByText(
          tab === "comentarios"
            ? "Comentários recebidos"
            : "Evolução das interações",
          { exact: true },
        )
        .first()
        .waitFor();
      await page.waitForTimeout(500);
      for (const x of await btn("Fechar").all())
        if (await x.isVisible())
          await x.click({ timeout: 800 }).catch(() => {});
      const result = await page.evaluate(() =>
        [
          ...document.querySelectorAll(
            "html,body,main,[data-business-workspace],#historico,article,section,form",
          ),
        ]
          .filter((x) => x.scrollWidth > x.clientWidth + 2)
          .map((x) => [
            x.tagName,
            x.textContent.slice(0, 25),
            x.clientWidth,
            x.scrollWidth,
          ]),
      );
      console.log(width, tab, JSON.stringify(result));
      if (process.env.IG_PREVIEW) {
        const box = await page
          .locator("[data-business-workspace]")
          .boundingBox();
        const { width: w, height: h } = page.viewportSize();
        await page.screenshot({
          clip: {
            x: Math.max(box.x, 0),
            y: Math.max(box.y, 0),
            width: Math.min(box.width, w - box.x),
            height: h - Math.max(box.y, 0) - 10,
          },
          path: process.env.IG_PREVIEW + "/" + tab + "-" + width + ".png",
        });
      }
      assert.deepEqual(result, []);
      await page
        .getByRole("link", { name: "Ver conversa", exact: true })
        .first()
        .waitFor();
      const href=await page.getByRole("link",{name:"Ver conversa",exact:true}).first().getAttribute("href");
      assert.ok(href.startsWith("/inbox?canal=instagram&conversation=cv_"+id));
      if (tab === "resultados")
        await page.getByText("50%", { exact: true }).first().waitFor();
      if (width !== 1440) continue;
      if (tab === "comentarios") {
        await page.getByRole("link", { name: "Próxima" }).click();
        await page.waitForURL(/pagina=2/);
        await page.getByRole("link", { name: "Anterior" }).click();
        await page.waitForURL(/pagina=1/);
        await btn("Responder").first().click();
        await page.locator("article textarea").first().waitFor();
        await page.getByLabel("Status da resposta").selectOption("equipe");
        await btn("Buscar").click();
        await page.waitForURL(/respostas=equipe/);
        await page.getByText("Equipe", { exact: true }).first().waitFor();
        assert.equal(await btn("Responder").count(), 0);
        await page.getByLabel("Status da resposta").selectOption("automacao");
        await btn("Buscar").click();
        await page.waitForURL(/respostas=automacao/);
        await page
          .locator("article")
          .getByText(/Automação ·/)
          .first()
          .waitFor();
        await page
          .getByLabel("Buscar por texto, autor ou publicação")
          .fill("nenhum-resultado-qa");
        await btn("Buscar").click();
        await page
          .getByText("Nenhum registro encontrado com esses filtros.")
          .waitFor();
      } else {
        await page.getByLabel("Período", { exact: true }).selectOption("7");
        await page.waitForURL(/periodo=7/);
        await btn("Analisar e sugerir com IA").click();
        await page
          .getByText("Simulação local", { exact: true })
          .first()
          .waitFor();
        await page
          .locator('a[href*="automacao="][href*="historico"]')
          .first()
          .click();
        await page.waitForURL(/automacao=.*#historico/);
        await page
          .getByRole("link", { name: "Ver todas", exact: true })
          .waitFor();
      }
    }
  }
  assert.deepEqual(errors, []);
} finally {
  sql(`delete from message where conversation_id in (select 'cv_'||person_id from instagram_automation_event where connection_key='zernio:${id}');
    delete from conversation where id in (select 'cv_'||person_id from instagram_automation_event where connection_key='zernio:${id}');
    delete from contact where id in (select 'ct_'||person_id from instagram_automation_event where connection_key='zernio:${id}')`);
  sql(
    "delete from instagram_automation_event where connection_key='zernio:" +
      id +
      "';delete from instagram_automation where connection_key='zernio:" +
      id +
      "';delete from instagram_credentials where id='" +
      id +
      "' and account_ref='" +
      id +
      "'",
  );
  await browser.close();
}
