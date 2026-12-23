import { escolherSecao } from "./escolher-rede-social.mjs";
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
let page;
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
  page = await ctx.newPage();

  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(14000);
  const go = async (path) => {
    await page.goto(site + path, {
      waitUntil: "domcontentloaded",
      timeout: 35000,
    });
    await page.waitForTimeout(850);
  };
  const dir = process.env.INTEL_DIR;
  const shots = async (name) => {
    await page.mouse.move(0, 0);
    await page.waitForTimeout(200);
    if (dir) await page.screenshot({ path: dir + "/" + name + ".png" });
    const issues = await page.evaluate(() =>
      [...document.querySelectorAll("main,main section,main nav,dialog[open]")]
        .filter((e) => e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 2)
        .map((e) => [e.tagName, e.scrollWidth, e.clientWidth]),
    );
    assert.deepEqual(issues, [], name);
  };
  const { randomUUID, randomBytes, createHash } = await import("node:crypto");
  const post = randomUUID(),
    contact = "test" + Date.now(),
    token = randomBytes(32).toString("base64url");
  const digest = createHash("sha256").update(token).digest("hex");
  const org = "(select id from organization)";
  const target = "/portal?guia=publicacoes";
  const doc = JSON.stringify({
    caption: "Oferta " + post,
    type: "image",
    schedule: null,
    media: "",
    accounts: ["local-fb"],
  });
  const portal = await browser.newContext({ serviceWorkers: "block" });
  await portal.route("**/*", (r) =>
    new URL(r.request().url()).origin === site ? r.continue() : r.abort(),
  );
  await portal.addCookies([
    { name: "wordpane_customer_portal", value: token, url: site },
  ]);
  const customer = await portal.newPage();
  customer.setDefaultTimeout(10000);
  try {
    sql(`begin;insert into contact(id,organization_id,wa_identity,name) values('${contact}',${org},'${contact}','Estúdio Social Teste');
    with m as (insert into customer_portal_member(organization_id,contact_id,email,role) values(${org},'${contact}','${contact}@example.test','manager') returning id)
    insert into customer_portal_session(organization_id,member_id,digest,expires_at) select ${org},id,'${digest}',now()+interval '15 minutes' from m;
    insert into marketing_social_post(organization_id,id,simulation,owner_id,key_id,document) values(${org},'${post}',true,(select user_id from member),'local','${doc}');commit;`);
    await go("/marketing?section=social");
    await escolherSecao(page,"Aprovações");
    const btn = page.getByRole("button", { name: "Disponibilizar no portal" });
    await btn.waitFor();
    page.on("dialog", (d) => d.accept());
    async function send() {
      const sel = page
        .locator("select")
        .filter({ has: page.locator('option[value="' + post + '"]') });
      await sel.selectOption(post);
      await page
        .locator("select")
        .filter({ has: page.locator('option[value="' + contact + '"]') })
        .selectOption(contact);
      await btn.click();
      await page.getByRole("dialog").getByRole("button",{name:"Disponibilizar",exact:true}).click();
      await page
        .getByText(/Disponível no portal em/)
        .first()
        .waitFor();
      await page.waitForTimeout(600);
      await customer.goto(site + target);
      await customer.getByText("Oferta " + post, { exact: true }).waitFor();
    }
    await send();
    for (const width of [1440, 390, 320]) {
      await customer.setViewportSize({ width, height: 880 });
      await customer.waitForTimeout(280);
      assert(
        await customer.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      await customer.screenshot({ path: dir + "/portal-" + width + ".png" });
    }
    await customer.locator('textarea[name="note"]').fill("Ajustar a chamada");
    await customer.getByRole("button", { name: "Solicitar ajustes" }).click();
    await customer.getByText("Ajustes solicitados", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Atualizar fila" }).click();
    await page
      .getByText("Ajustar a chamada", { exact: true })
      .first()
      .waitFor();
    await send();
    await customer.getByRole("button", { name: "Aprovar conteúdo" }).click();
    await customer.getByText("Aprovada", { exact: true }).waitFor();
    assert.equal(
      sql("select state from marketing_social_post where id='" + post + "'"),
      "client_approved",
    );
    console.log("Portal, solicitação de ajustes e aprovação sem envio OK");
  } finally {
    sql(
      "delete from marketing_social_post where simulation and id='" +
        post +
        "';delete from contact where id='" +
        contact +
        "'",
    );
  }
} finally {
  await browser.close();
}
