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
  sql("select count(*) from member") !== "1"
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
 select '${id}',id,'zernio','123456','qa-local','demo_local','${token[0]}','${token[1]}','${token[2]}' from organization`);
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
  const fileId = crypto.randomUUID();
  await page.route("**/api/instagram/automation-files*", (r) =>
    r.fulfill({
      json: {
        files: [
          {
            id: fileId,
            name: "Catálogo.pdf",
            kind: "document",
            mime: "application/pdf",
          },
        ],
        more: false,
      },
    }),
  );
  let fail = false;
  let saves = 0;
  const checkWidth = async () =>
    assert.deepEqual(
      await page.evaluate(() =>
        Array.from(
          document.querySelectorAll(
            "form,form section, form nav,form aside,[data-pane]",
          ),
        )
          .filter((e) => e.scrollWidth > e.clientWidth + 2)
          .map((e) => e.tagName + " " + e.textContent.slice(0, 35)),
      ),
      [],
    );
  await page.route("**/api/settings/instagram-automations*", async (r) => {
    if (r.request().method() === "POST") {
      const data = r.request().postDataJSON();
      if (
        data.action !== "save" ||
        data.publish !== false ||
        data.rule.name !== id ||
        data.connection !== "zernio:qa-local"
      ) {
        errors.push("Operação inesperada bloqueada");
        return r.abort();
      }
      saves++;
      return r.continue();
    }
    assert.equal(r.request().method(), "GET");
    const cursor = new URL(r.request().url()).searchParams.get("cursor");
    if (fail) {
      fail = false;
      return r.fulfill({
        status: 503,
        json: { error: { message: "Falha de teste" } },
      });
    }
    const n = cursor === null ? 0 : cursor === "a+/=" ? 1 : 2;
    const posts = Array.from({ length: 20 }, (_, j) => {
      const key = n * 20 + j;
      return {
        id: String(100 + key),
        caption:
          key === 23
            ? "𝑴𝒂𝒓𝒊𝒂 Necessaire Remédios"
            : "Bolsa " + key + " " + "x".repeat(1200),
        publishedAt: "2026-09-17T12:00:00Z",
        kind: key % 2 ? "reel" : "post",
        url: "https://www.instagram.com/reel/demo" + key + "/",
        thumbnail:
          key === 23
            ? "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='64'%3E%3Ccircle cx='32' cy='32' r='30' fill='green'/%3E%3C/svg%3E"
            : null,
      };
    });
    if (n === 2) posts.unshift({ ...posts[0], id: "100" });
    await r.fulfill({ json: { posts, next: ["a+/=", "page3", null][n] } });
  });
  const checkCards = async (count) => {
    const cards = page.locator("button[data-post]");
    assert.equal(await cards.count(), count);
    const clipped = await cards.evaluateAll((items) =>
      items.filter((card) => {
        const bounds = card.getBoundingClientRect();
        return [...card.children].some((child) => {
          const rect = child.getBoundingClientRect();
          return rect.top < bounds.top - 1 || rect.bottom > bounds.bottom + 1 ||
            rect.left < bounds.left - 1 || rect.right > bounds.right + 1;
        });
      }).map((card) => card.dataset.post),
    );
    assert.deepEqual(clipped, [], "Miniatura e legenda devem caber no cartão");
  };
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 850 });
    await page.goto(site + "/automacoes-instagram?regra=nova");
    await page
      .getByRole("combobox", { name: "Publicação", exact: true })
      .selectOption("post");
    await btn("Buscar publicações").click();
    await page.getByText("20 de 20 carregadas").waitFor();
    await checkCards(20);
    await btn("Lista").click();
    await checkCards(20);
    await btn("Grade").click();
    const search = page.getByRole("searchbox");
    await search.fill("maria necessaire remedios");
    fail = true;
    await btn("Buscar em todas").click();
    await page.getByText("Falha de teste").waitFor();
    await btn("Tentar novamente").click();
    await page.getByText("1 de 40 carregadas").waitFor();
    await btn("Lista").click();
    await page.locator("[data-post='123']").click();
    await page.getByAltText("Prévia da publicação selecionada").waitFor();
    await search.fill("");
    await btn("Carregar todas").click();
    await page.getByText("60 de 60 carregadas").waitFor();
    await checkCards(60);
    await btn("Grade").click();
    await page.getByLabel("Tipo de publicação").selectOption("reel");
    await page.getByText("30 de 60 carregadas").waitFor();
    await btn("Selecionar filtradas (30)").click();
    await page.getByText("30 de 500 selecionadas").waitFor();
    await page.locator("[data-post='123']").click();
    await page.getByText("29 de 500 selecionadas").waitFor();
    await btn("Limpar seleção").click();
    await page.locator("[data-post='123']").click();
    await search.fill("https://www.instagram.com/reels/demo23/?igsh=abc");
    await page.getByText("1 de 60 carregadas").waitFor();
    assert.equal(await page.getByLabel("ID da mídia").inputValue(), "123");
    await checkWidth();
    await page.getByLabel("Nome da regra").fill(id);
    await btn("Revisar e ativar").click();
    await page.getByPlaceholder("eu quero, tenho interesse").waitFor();
    // Deixe a validação concluir o foco no primeiro campo antes de digitar.
    await page.evaluate(() => new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    ));
    await page
      .getByPlaceholder("eu quero, tenho interesse")
      .fill("eu quero, tenho interesse");
    for (const term of ["Tenho interesse!", "EU QUERO", "eu quero saber"]) {
      await page.getByLabel("Comentário de exemplo").fill(term);
      await page
        .getByText(
          term.endsWith("saber")
            ? "O comentário não corresponde à regra."
            : "O comentário corresponde à regra.",
          { exact: true },
        )
        .waitFor();
    }
    await page.getByLabel("Comentário de exemplo").fill("eu quero");
    const direct = page.getByLabel("Primeira mensagem no Direct", {
      exact: true,
    });
    await direct.fill(
      "Oi, {{usuario}}! https://exemplo.com.br/" + "produto".repeat(18),
    );
    await page
      .getByLabel("Resposta pública", { exact: true })
      .fill("Veja seu Direct, {{usuario}}! 💚");
    const side = page.locator("form aside");
    assert.equal(await side.locator("select option").count(), 3);
    const [comment, participant, privateTitle, publicTitle] = await side
      .locator("input, select, h3")
      .evaluateAll((items) =>
        items.map((item) => {
          const { x, width, height } = item.getBoundingClientRect();
          return { x, width, height };
        }),
      );
    assert.deepEqual(comment, participant);
    assert.equal(privateTitle.x, publicTitle.x);
    assert.ok(
      await side.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    assert.deepEqual(
      await page.evaluate(() =>
        Array.from(document.querySelectorAll("form section,form,[data-post]"))
          .filter((e) => e.scrollWidth > e.clientWidth + 2)
          .map((e) => e.tagName),
      ),
      [],
    );
    await direct.fill(
      "Oi, {{usuario}}! 🌷 Quer receber nosso catálogo? Responda SIM.",
    );
    await btn("Concluir").click();
    await btn("Adicionar variação pública").click();
    await page
      .getByLabel("Variação pública 2", { exact: true })
      .fill("Enviei no Direct! 💚");
    await side.getByText("Enviei no Direct! 💚").waitFor();
    await btn("Variação 1").click();
    await checkWidth();
    if (width === 1440) {
      await btn("Sugerir com IA").click();
      await page
        .getByLabel("Legenda ou contexto da publicação")
        .fill("Catálogo de bordados");
      await btn("Gerar sugestão").click();
      await btn("Usar no lugar do texto atual").click();
      assert.match(await direct.inputValue(), /Vi seu comentário/);
    }
    await btn("Sequência").click();
    await page.getByLabel("Adicionar ação").selectOption("file");
    await page.getByLabel("Arquivo da automação").selectOption(fileId);
    await side.getByText("Catálogo.pdf").waitFor();
    await checkWidth();
    await btn("Remover").click();
    await btn("Funil e equipe").click();
    await page
      .getByRole("combobox", { name: "Funil de vendas", exact: true })
      .selectOption({ index: 1 });
    await page
      .getByRole("combobox", { name: "Etapa ao comentar" })
      .selectOption({ index: 1 });
    await checkWidth();
    await btn("Publicações").click();
    assert.equal(await page.getByLabel("ID da mídia").inputValue(), "123");
    await btn("Mensagens").click();
    await btn("Revisar e ativar").click();
    await page.getByRole("dialog", { name: "Revisar automação" }).waitFor();
    assert.equal(saves, 0);
    await btn("Voltar à edição").click();
    if (width === 320) {
      const saveDraft = async () => {
        const response = page.waitForResponse(
          (r) =>
            r.request().method() === "POST" &&
            r.url().endsWith("/api/settings/instagram-automations"),
        );
        await btn("Salvar rascunho").click();
        const res = await response;
        assert.equal(res.status(), 200);
        const result = await res.json();
        assert.equal(result.active, false);
        await page.waitForURL(site + "/automacoes-instagram");
        return result.id;
      };
      const draft = await saveDraft();
      const directory = page.getByRole("region", {
        name: "Regras cadastradas",
      });
      await directory.getByText(id, { exact: true }).waitFor();
      await directory.getByRole("searchbox").fill("TENHO INTERESSE");
      await directory.getByText(id, { exact: true }).waitFor();
      await directory.getByLabel("Situação da automação").selectOption("Ativa");
      await directory
        .getByText("Nenhuma regra corresponde aos filtros")
        .waitFor();
      await btn("Limpar filtros").click();
      await checkWidth();
      const link = directory.getByLabel("Ver resultados de " + id);
      assert.ok((await link.getAttribute("href")).includes(draft));
      await link.click();
      await page
        .getByRole("heading", { name: "Resumo de desempenho" })
        .waitFor();
      assert.equal(
        await page.getByLabel("Automação", { exact: true }).inputValue(),
        draft,
      );
      await page.goto(site + "/automacoes-instagram?regra=" + draft);
      await btn("Mensagens").click();
      assert.match(await direct.inputValue(), /catálogo/);
      await btn("Variação 2").click();
      assert.equal(
        await page
          .getByLabel("Variação pública 2", { exact: true })
          .inputValue(),
        "Enviei no Direct! 💚",
      );
      await direct.fill("Atualização no teste");
      assert.equal(await saveDraft(), draft);
      assert.equal(saves, 2);
    }
    console.log("OK", width);
  }
  assert.deepEqual(errors, []);
} finally {
  sql(
    `delete from instagram_automation where name='${id}' and connection_key='zernio:qa-local' and active_since is null`,
  );
  sql(
    `delete from instagram_credentials where id='${id}' and account_ref='qa-local'`,
  );
  await browser.close();
}
