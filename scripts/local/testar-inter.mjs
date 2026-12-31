// Somente no CRM de demonstração na porta 3220, com os contatos do seed local.
// node --env-file=.env.local-test scripts/local/testar-inter.mjs
import assert from "node:assert/strict";
import { chromium } from "playwright";

const site = "http://127.0.0.1:3220";
const username = process.env.LOCAL_ADMIN_EMAIL;
const password = process.env.LOCAL_ADMIN_PASSWORD;
assert(username && password);
const login = await fetch(site + "/api/auth/sign-in/email", {
  method: "POST",
  redirect: "error",
  headers: { origin: site, "content-type": "application/json" },
  body: JSON.stringify({ email: username, password }),
});
assert.equal(login.status, 200);
const browser = await chromium.launch({ channel: "chrome", headless: true });
const errors = [];
const onlyLocal = (route) =>
  new URL(route.request().url()).origin === site
    ? route.continue()
    : route.abort();
const capture = async (page, stage) => {
  if (process.env.INTER_UI_DIR)
    await page.screenshot({
      path: process.env.INTER_UI_DIR + "/" + stage + ".png",
    });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
  );
};
try {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 925 },
  });
  await ctx.route("**/*", onlyLocal);
  await ctx.addCookies(
    login.headers.getSetCookie().map((item) => {
      const [name, ...rest] = item.split(";")[0].split("=");
      return { name, value: rest.join("="), url: site };
    }),
  );
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(e.name));
  page.setDefaultTimeout(10000);
  await page.goto(site + "/settings/modules/inter");
  const activate = page.getByRole("button", { name: "Ativar módulo" });
  if (await activate.isVisible()) await activate.click();
  await page
    .getByRole("link", { name: "Ver cobranças", exact: true })
    .first()
    .waitFor();
  const config = await ctx.request.get(site + "/api/inter");
  assert.equal(config.status(), 200);
  const data = await config.json();
  assert(
    data.local === true && data.canWrite && data.connection === null,
    "Exige o simulador local",
  );
  await page.goto(site + "/recorrencias");
  await page
    .getByRole("button", { name: "Nova cobrança", exact: true })
    .first()
    .click();
  await page.locator('a[href="/banco-inter?nova=1"]').first().click();
  await page.getByLabel("Buscar contato").fill("Marina Costa");
  await page
    .getByRole("button", { name: /Marina Costa/ })
    .first()
    .click();
  const due = new Date(Date.now() + 86400000 * 7).toISOString().slice(0, 10);
  const fields = {
    description: "Demonstração de serviço · Banco Inter",
    amount: "125,00",
    dueDate: due,
    name: "Marina Costa",
    document: "52998224725",
    email: "",
    phone: "",
    zip: "01001000",
    address: "Praça da Sé",
    number: "1",
    complement: "",
    district: "Centro",
    city: "São Paulo",
  };
  const form = page.locator("#inter-charge");
  for (const [name, value] of Object.entries(fields))
    await form.locator('[name="' + name + '"]').fill(value);
  await form.locator('[name="state"]').selectOption("SP");
  await capture(page, "inter-formulario");
  await page.getByRole("button", { name: "Revisar cobrança" }).click();
  const submit = page.getByRole("button", { name: "Simular cobrança" });
  await submit.waitFor();
  await capture(page, "inter-revisao");
  const created = page.waitForResponse(
    (r) => r.url() === site + "/api/inter" && r.request().method() === "POST",
  );
  await submit.click();
  const response = await created;
  assert.equal(response.status(), 200);
  const { charge } = await response.json();
  assert(
    charge.environment === "sandbox" &&
      charge.state === "open" &&
      charge.amountCents === 12500,
  );
  assert(new URL(charge.link).origin === site);
  const payload = response.request().postDataJSON();
  const repeat = await ctx.request.post(site + "/api/inter", {
    data: payload,
    headers: { origin: site },
  });
  assert.equal(repeat.status(), 200);
  assert((await repeat.json()).charge.id === charge.id);
  await page.getByRole("link", { name: "Abrir fatura" }).waitFor();
  assert.equal(
    await page.locator('a[href^="mailto:"], a[href*="wa.me/"]').count(),
    0,
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await capture(page, "inter-detalhes-mobile");
  await page.setViewportSize({ width: 1440, height: 925 });
  await page.goto(site + "/banco-inter");
  await page.getByText(fields.description).first().waitFor();
  await capture(page, "inter-cobrancas");
  const anon = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  await anon.route("**/*", onlyLocal);
  const invoice = await anon.newPage();
  const loaded = await invoice.goto(charge.link);
  assert.equal(loaded.status(), 200);
  const body = await invoice.locator("body").innerText();
  assert(
    body.includes("Simulação local") &&
      body.includes("125,00") &&
      !body.includes("Marina"),
  );
  await capture(invoice, "inter-fatura-mobile");
  const altered =
    charge.link.slice(0, -1) + (charge.link.endsWith("a") ? "b" : "a");
  const invalid = await anon.request.get(altered);
  assert(
    invalid.status() === 404 ||
      !(await invalid.text()).includes(fields.description),
  );
  assert.equal((await anon.request.get(charge.link + "/pdf")).status(), 404);
  assert.equal((await anon.request.get(site + "/api/inter")).status(), 401);
  assert.deepEqual(errors, []);
  console.log(
    "Inter local OK. Financeiro, revisão, emissão simulada, idempotência, celular, fatura pública e restrições.",
  );
} finally {
  await browser.close();
}
