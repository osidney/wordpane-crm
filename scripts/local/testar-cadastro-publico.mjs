// Prévia com respostas de cadastro simuladas, exclusivamente no CRM local.
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";

const root = "http://127.0.0.1:3220",
  dest = process.env.SCREEN_DIR || "/tmp/cadastro-publico";
mkdirSync(dest, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({ serviceWorkers: "block" });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(6000);
  await page.route("**/*", async (r) => {
    const req = r.request(),
      url = new URL(req.url());
    if (url.origin !== root) return r.abort();
    if (
      url.pathname === "/api/contact-registration" &&
      !req.postDataJSON().submission
    )
      return r.fulfill({
        json: {
          kind: "person",
          canChooseKind: true,
          canAddPeople: true,
          marketing: true,
          missing: [
            "name",
            "email",
            "phone",
            "cpfCnpj",
            "companyName",
            "postalCode",
            "address",
            "addressNumber",
            "complement",
            "province",
            "city",
            "state",
            "country",
            "website",
          ],
          socials: ["instagram"],
        },
      });
    if (
      ["/api/contact-registration", "/api/billing-registration"].includes(
        url.pathname,
      )
    )
      return r.fulfill({
        json: { saved: true, whatsappUrl: "https://wa.me/5551999990000" },
      });
    return req.method() === "GET" ? r.continue() : r.abort();
  });
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ["completar-cadastro", "cadastro-faturamento"]) {
      const billing = path.includes("faturamento");
      await page.goto(root + "/" + path + "#" + "x".repeat(43));
      await page.locator("form input[name=name]").first().waitFor();
      await page.evaluate(() => document.fonts.ready);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      );
      await page.screenshot({
        path: dest + "/" + path + "-" + width + ".png",
        fullPage: true,
      });
      await page.locator("input[name=name]").fill("Pessoa de teste");
      if (billing) {
        for (const [k, v] of Object.entries({
          phone: "51999991111",
          email: "teste@example.com",
          address: "Rua Teste",
          addressNumber: "123",
          city: "Porto Alegre",
          province: "Centro",
          state: "RS",
          postalCode: "90000000",
          cpfCnpj: "12345678901",
        }))
          await page.locator('input[name="' + k + '"]').fill(v);
      } else {
        await page.getByText("Empresa", { exact: true }).click();
        await page.locator("input[name=companyName]").fill("Empresa exemplo");
        await page.getByText("Contatos da empresa").click();
        await page.getByText("Adicionar pessoa").click();
        await page.getByText("Remover pessoa").click();
      }
      await page.locator('form button[type="submit"]').click();
      await page.getByRole("link", { name: /Voltar à conversa/ }).waitFor();
      assert.equal(await page.evaluate(() => location.hash), "");
      console.log(path, width, "ok");
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
