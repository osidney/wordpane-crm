// Navegação sem gravar configurações ou submeter uma declaração fiscal.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = "http://127.0.0.1:3220";
const { LOCAL_ADMIN_EMAIL: email, LOCAL_ADMIN_PASSWORD: password } =
  process.env;
assert.ok(email && password, "Carregue a conta proprietária de teste local.");

const browser = await chromium.launch({
  channel: process.env.QA_BROWSER || "chrome",
  headless: true,
});
try {
  const page = await browser.newPage({
    locale: "pt-BR",
    serviceWorkers: "block",
  });
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => console.warn("Falha da página",e.name,e.message.slice(0,100)));
  const exportUrl = base + "/notas-fiscais/exportar?environment=";
  const anonymous = await page.request.get(exportUrl + "sandbox", { maxRedirects: 0 });
  assert.ok([302, 303, 307, 308, 401, 403, 404].includes(anonymous.status()));
  const response = await page.request.post(base + "/api/auth/sign-in/email", {
    headers: { origin: base },
    data: { email, password },
    maxRedirects: 0,
  });
  assert.equal(response.status(), 200, "Falha no login de teste local.");
  const csv = await page.request.get(exportUrl + "sandbox");
  assert.equal(csv.status(), 200);
  assert.match(csv.headers()["content-type"], /text\/csv/);
  assert.match(await csv.text(), /Identificador da DPS/);
  assert.equal((await page.request.get(exportUrl + "production")).status(), 404);
  console.log("OK · exportação autenticada, escopo de homologação e acesso anônimo bloqueado");
  await page.context().routeWebSocket(/.*/, (ws) => ws.close());
  await page.route("**/*", (route) => {
    const request = route.request();
    if (new URL(request.url()).origin !== base) return route.abort();
    if (!["GET", "HEAD", "OPTIONS"].includes(request.method()))
      return route.fulfill({ status: 204 });
    return route.continue();
  });
  const button = (name) => page.getByRole("button", { name });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 990 });
    const history = await page.goto(base + "/notas-fiscais", {
      waitUntil: "load",
    });
    assert.equal(
      history.status(),
      200,
      "Ative o módulo Notas fiscais de serviço para a organização de teste.",
    );
    await page.getByRole("heading", { name: /Notas de serviço/ }).waitFor();
    const close = button("Fechar aviso").first();
    if (await close.isVisible()) await close.click();
    const options = page.locator('button[aria-label="Mais opções"]');
    await options.click();
    const expanded = page.locator('button[aria-label="Mais opções"][aria-expanded="true"]');
    // O HTML pode estar visível antes de o React registrar o primeiro clique.
    if (!(await expanded.waitFor({timeout: 1500}).then(()=>true).catch(()=>false))) {
      await options.click();
      await expanded.waitFor();
    }
    await page.getByRole("link", { name: "Configuração fiscal" }).click();
    await page
      .getByText(/Ambiente de demonstração\. Use dados fictícios/)
      .waitFor();
    await button(/^Emissor Nacional/).click();
    await page.getByRole("heading", { name: /Empresa prestadora/ }).waitFor();
    assert.equal(
      await page
        .locator(
          'input[name="certificate"],input[name="password"],option[value="production"]',
        )
        .count(),
      0,
    );
    await page.locator('input[name="cnpj"]').fill("11222333000181");
    await page
      .getByPlaceholder("Cidade - UF ou código IBGE")
      .fill("Porto Alegre - RS");
    await page
      .locator('input[name="municipality"][value="4314902"]')
      .waitFor({ state: "attached" });
    await page.locator('select[name="regime"]').selectOption("simples");
    assert.equal(
      await page.locator('input[name="totalRate"]').isVisible(),
      true,
    );
    await page.locator('select[name="regime"]').selectOption("mei");
    assert.equal(
      await page
        .locator('input[name="totalRate"],input[name="municipalCode"]')
        .count(),
      0,
    );
    await page
      .getByLabel("Após o pagamento de contratos")
      .selectOption("review");
    assert.equal(
      await page
        .locator('input[name="automatic"],input[name="manualOnly"]')
        .count(),
      0,
    );
    assert.equal(
      await page.locator('select[name="environment"]').inputValue(),
      "sandbox",
    );
    const clipped = await page
      .locator(
        'form:has(input[name="cnpj"]) button,form:has(input[name="cnpj"]) input,form:has(input[name="cnpj"]) select',
      )
      .evaluateAll((controls) =>
        controls.some(
          (el) => el.getBoundingClientRect().right > innerWidth + 1,
        ),
      );
    assert.equal(clipped, false, "Há um controle fiscal fora da tela.");
    if (process.env.NFSE_PREVIEW_DIR) {
      await page
        .locator('input[name="service"]')
        .fill("Suporte técnico em informática");
      await page.locator('input[name="code"]').fill("010701");
      await page.locator('input[name="series"]').fill("1");
      await page.locator('input[name="series"]').blur();
      const viewport = page.viewportSize();
      await page.setViewportSize({ width, height: width === 390 ? 2800 : 1600 });
      await page.evaluate(() => document.fonts.ready.then(() => true));
      const configuration = page
        .locator('form:has(input[name="cnpj"])')
        .locator("..");
      await configuration.screenshot({
        path:
          process.env.NFSE_PREVIEW_DIR + "/configuracao-nfse-" + width + ".png",
        animations: "disabled",
      });
      await page.setViewportSize(viewport);
    }
    await button(/^Asaas/).click();
    await page.getByText("Tributos do Asaas").waitFor();
    await button(/^Notaas/).click();
    await page.getByText("Código nacional do serviço").waitFor();
    assert.equal(await page.locator('input[name="key"]').count(), 0);
    await page.getByRole("link", { name: "Voltar", exact: true }).click();
    await page.getByRole("heading", { name: /Notas de serviço/ }).waitFor();
    console.log(
      "OK",
      width,
      "px · histórico, emissores, município, regime e homologação local sem credenciais fiscais",
    );
  }
} finally {
  await browser.close();
}
