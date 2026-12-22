// Exclusivo do simulador Docker local. node --env-file=.env.local-test scripts/local/testar-comercio.mjs
import assert from "node:assert/strict";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PDFDocument, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import { chromium } from "playwright";

const site = "http://127.0.0.1:3220";
const docker = (args, input) =>
  execFileSync("docker", args, { input, encoding: "utf8" }).trim();
assert.equal(
  docker([
    "exec",
    "wordpane-crm-local-app-1",
    "printenv",
    "WORDPANE_LOCAL_SIMULATOR",
  ]),
  "1",
);
assert.equal(
  docker(["exec", "wordpane-crm-local-app-1", "printenv", "APP_BASE_URL"]),
  site,
);
const sql = (query) =>
  docker(
    [
      "exec",
      "-i",
      "wordpane-crm-local-postgres-1",
      "psql",
      "-qXAt",
      "-v",
      "ON_ERROR_STOP=1",
      "-U",
      "postgres",
      "-d",
      "wordpane",
    ],
    query,
  );
const q = (v) => "'" + String(v).replaceAll("'", "''") + "'";
const org = q(sql("select id from organization limit 1"));
assert.notEqual(org, "''");
const out = await mkdtemp(join(tmpdir(), "wp-comercio-"));
const contact = "qa-portal-" + randomUUID();
const name = "Suporte e hospedagem profissional";
const planId = randomUUID();
const token = randomBytes(32).toString("base64url");
const digest = createHash("sha256").update(token).digest("hex");
const plan = {
  name,
  description: "Monitoramento e suporte técnico para o seu site.",
  category: "Infraestrutura",
  benefits: "Backup diário\nCertificado SSL\nSuporte especializado",
  icon: "",
  price: 18900,
  setup: 5000,
  cycle: "monthly",
  term: 12,
  minimum: 6,
  autoRenew: false,
  featured: true,
  cancellation: "Solicite a alteração pelo portal do cliente.",
  adjustment: "Anual",
  mode: "direct",
  templateId: "",
  fiscalCode: "",
  fiscalDescription: "",
  fiscalProvider: "asaas",
  fiscalRule: "manual",
  fiscalReview: true,
  automatic: false,
  createTask: false,
  createLead: false,
  welcome: true,
  trialDays: 7,
  discount: 10,
};
const browser = await chromium.launch({ channel: "chrome", headless: true });
const errors = [];
const context = async () => {
  const ctx = await browser.newContext({
    serviceWorkers: "block",
    viewport: { width: 1280, height: 900 },
  });
  await ctx.route("**/*", (route) =>
    new URL(route.request().url()).origin === site
      ? route.continue()
      : route.abort(),
  );
  ctx.on("page", (page) => page.on("pageerror", (e) => errors.push(e.name)));
  return ctx;
};
const go = async (page, path) => {
  const res = await page.goto(site + path, { waitUntil: "domcontentloaded" });
  assert.equal(res.status(), 200, path);
  assert.equal(new URL(page.url()).pathname, path.split("?")[0]);
  await page.locator("main h1").first().waitFor({ timeout: 12000 });
};
const shot = async (page, label) => {
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
    label + " excedeu a largura",
  );
  await page.screenshot({
    path: join(out, label + ".png"),
    fullPage: true,
    animations: "disabled",
    mask: [
      page.locator(".portal-plan").filter({ hasNotText: name }),
      page.locator(".portal-document"),
    ],
  });
};
let added = [];
try {
  const admin = await context();
  const login = await admin.request.post(site + "/api/auth/sign-in/email", {
    headers: { origin: site },
    maxRedirects: 0,
    data: {
      email: process.env.LOCAL_ADMIN_EMAIL,
      password: process.env.LOCAL_ADMIN_PASSWORD,
    },
  });
  assert.equal(login.status(), 200);
  added = sql(`begin;
 insert into contact(id,organization_id,wa_identity,name) values('${contact}',${org},'${contact}','Estúdio Horizonte');
 with enrolled as (insert into customer_portal_member(organization_id,contact_id,email,role) values(${org},'${contact}','${contact}@example.test','manager') returning id)
 insert into customer_portal_session(organization_id,member_id,digest,expires_at) select ${org},id,'${digest}',now()+interval '15 minutes' from enrolled;
 insert into commerce_plan(id,organization_id,data,published) values('${planId}',${org},${q(JSON.stringify(plan))}::jsonb,true);
 insert into settings_module(organization_id,module) values(${org},'commerce'),(${org},'fiscal'),(${org},'customer_portal') on conflict do nothing returning module;
 commit;`)
    .split("\n")
    .filter(Boolean);
  const portal = await context();
  await portal.addCookies([
    {
      name: "wordpane_customer_portal",
      domain: "127.0.0.1",
      path: "/portal",
      httpOnly: true,
      value: token,
    },
  ]);
  const page = await portal.newPage();
  const visitor = await context();
  const loginPage = await visitor.newPage();
  await go(loginPage, "/portal");
  for (const width of [320, 390, 1280]) {
    await loginPage.setViewportSize({ width, height: 820 });
    await shot(loginPage, "login-" + width);
  }
  await visitor.close();
  page.setDefaultTimeout(12000);
  await go(page, "/portal?guia=catalogo");
  const choice = page.locator(".portal-plan").filter({ hasText: name });
  await choice.getByRole("button", { name: "Revisar contrato" }).waitFor();
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 820 });
    assert.equal(await page.locator(".client-bottom").isVisible(), width <= 800);
    await shot(page, "catalogo-" + width);
  }
  await choice.getByRole("button", { name: "Revisar contrato" }).click();
  await page.waitForURL(
    (url) =>
      url.searchParams.get("guia") === "contratos" &&
      url.searchParams.has("contrato"),
  );
  const id = new URL(page.url()).searchParams.get("contrato");
  const accept = page
    .locator("form")
    .filter({ has: page.locator("input[name=terms]") });
  await accept.waitFor();
  const crm = await admin.newPage();
  await crm.addInitScript(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text) => {
          window.copied = text;
        },
      },
    }),
  );
  await go(crm, "/contratos");
  await crm.waitForLoadState("load");
  await crm.waitForTimeout(600);
  const later = crm.getByRole("button", { name: "Continuar depois", exact: true });
  if (await later.waitFor({ timeout: 5000 }).then(() => true, () => false)) {
    await later.click();
    await later.waitFor({ state: "hidden" });
  }
  const card = crm
    .locator("article")
    .filter({ hasText: name })
    .filter({ hasText: "Estúdio Horizonte" })
    .first();
  await card
    .getByRole("button", { name: "Copiar link de assinatura" })
    .click({ timeout: 6000 });
  assert.equal(await crm.evaluate(() => window.copied), page.url());
  await crm.close();
  sql(
    "update customer_portal_member set role='finance' where contact_id=" +
      q(contact),
  );
  await page.reload();
  await page.getByText(/Somente o gestor da conta/).waitFor();
  assert.equal(await accept.count(), 0);
  sql(
    "update customer_portal_member set role='manager' where contact_id=" +
      q(contact),
  );
  await page.reload();
  await accept.waitFor();
  const dates = sql(
    "select to_char(ends_on-1,'DD/MM/YYYY')||','||to_char(minimum_until-1,'DD/MM/YYYY') from commerce_contract where contact_id=" +
      q(contact) +
      " and id=" +
      q(id),
  ).split(",");
  assert.equal(dates.length, 2);
  const shown = await page.locator(".portal-dates").textContent();
  for (const day of dates) assert(shown.includes(day), "Último dia incorreto");
  const price = await page.locator(".portal-plan-price").textContent();
  assert(
    price.includes("189,00") &&
      price.includes("10%") &&
      price.includes("7 dias"),
  );
  assert.equal(await accept.evaluate((form) => form.checkValidity()), false);
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 820 });
    await shot(page, "contrato-" + width);
  }
  await accept.locator("input[name=terms]").check();
  assert.equal(await accept.evaluate((form) => form.checkValidity()), false);
  await accept.locator("input[name=commitment]").check();
  assert.equal(await accept.evaluate((form) => form.checkValidity()), false);
  const signer = accept.locator("input[name=signerName]");
  await signer.fill("Ana");
  assert.equal(await accept.evaluate((form) => form.checkValidity()), false);
  const fullName = "Ana Paula da Silva";
  await signer.fill(fullName);
  assert.equal(await accept.evaluate((form) => form.checkValidity()), true);
  await page.getByText(fullName, { exact: true }).waitFor();
  await shot(page, "assinatura-1280");
  await accept.getByRole("button").click();
  await page.getByText(/Aceite registrado em/).waitFor();
  await page.getByText("Contrato assinado", { exact: true }).waitFor();
  await page.getByText(fullName, { exact: true }).waitFor();
  assert.equal(await accept.count(), 0);
  await shot(page, "assinado-1280");
  assert.equal(
    sql("select state from commerce_contract where id=" + q(id)),
    "accepted",
  );
  const pdf = await portal.request.get(
    site + "/portal/contrato/" + encodeURIComponent(id),
    {
      maxRedirects: 0,
    },
  );
  assert.equal(pdf.status(), 200);
  assert.equal((await pdf.body()).subarray(0, 5).toString(), "%PDF-");
  assert.equal(
    (
      await admin.request.get(
        site + "/portal/contrato/" + encodeURIComponent(id),
        { maxRedirects: 0 },
      )
    ).status(),
    404,
  );
  const pdfDoc = await PDFDocument.load(await pdf.body());
  const pdfText = pdfDoc.context
    .enumerateIndirectObjects()
    .flatMap(([, stream]) => {
      if (!(stream instanceof PDFRawStream)) return [];
      const content = Buffer.from(decodePDFRawStream(stream).decode()).toString(
        "latin1",
      );
      return Array.from(content.matchAll(/<([A-Fa-f0-9]+)> Tj/g), (m) =>
        Buffer.from(m[1], "hex").toString("latin1"),
      );
    })
    .join(" ");
  assert(pdfText.includes(fullName), "PDF sem o nome digitado");
  assert(
    !pdfText.includes("IP registrado"),
    "PDF do cliente expôs dados internos",
  );
  const doc = site + "/portal/contrato/" + encodeURIComponent(id);
  for (const role of ["support", "finance", "manager"]) {
    sql(
      `update customer_portal_member set role='${role}' where contact_id='${contact}' and organization_id=${org}`,
    );
    assert.equal(
      (await portal.request.get(doc)).status(),
      role === "support" ? 404 : 200,
    );
  }
  for (const tab of ["inicio", "servicos", "financeiro", "notas"]) {
    await go(page, "/portal?guia=" + tab);
    if (tab === "servicos") await page.getByText(name).first().waitFor();
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 820 });
      await shot(page, tab + "-" + width);
    }
  }
  const team = await admin.newPage();
  for (const path of ["/servicos", "/contratos", "/notas-fiscais"]) {
    await go(team, path);
    await team.waitForLoadState("load");
    await team.waitForTimeout(700);
    for (const width of [320, 390, 1280]) {
      await team.setViewportSize({ width, height: 820 });
      console.log(path, width);
      assert(
        await team.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        path + " excedeu a largura",
      );
      if (path !== "/notas-fiscais") {
        await team
          .getByRole("button", {
            name: path === "/servicos" ? "Novo plano" : "Novo contrato",
            exact: true,
          })
          .first()
          .click({ timeout: 6000 });
        const dialog = team.getByRole("dialog").last();
        await dialog.waitFor({ timeout: 6000 });
        assert(
          await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
          path + " modal excedeu a largura",
        );
        await team.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden", timeout: 5000 });
      }
    }
    assert(
      !(await team.getByText(/Application error|Erro inesperado/).count()),
    );
  }
  assert.deepEqual(errors, []);
  console.log(
    "Portal, aceite, PDF, isolamento e telas administrativas OK.",
    out,
  );
} finally {
  await browser.close();
  sql(`begin;
 delete from commerce_contract where organization_id=${org} and contact_id='${contact}' and plan_id='${planId}';
 delete from commerce_plan where organization_id=${org} and id='${planId}';
 delete from contact where organization_id=${org} and id='${contact}';
 ${added.length ? "delete from settings_module where organization_id=" + org + " and module in (" + added.map(q).join(",") + ");" : ""}
 commit;`);
}
