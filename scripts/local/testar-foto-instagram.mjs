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
  const src = "https://example.invalid/" + id + ".webp";
  await page.route(src, (r) =>
    r.fulfill({
      path: "public/agent-portraits/alice.webp",
      contentType: "image/webp",
    }),
  );
  sql(`begin;
  insert into contact(id,organization_id,wa_identity,channel,name) select '${id}',id,'ig:${id}','instagram','Ana QA Foto' from organization;
  insert into conversation(id,organization_id,contact_id,channel,last_inbound_at,last_message_at) select '${id}',id,'${id}','instagram',now(),now() from organization;
  insert into lead(id,organization_id,contact_id,stage_id,position) select '${id}',organization_id,'${id}',id,-1 from pipeline_stage where funnel_id='principal' order by position limit 1;
  insert into instagram_profile_photo(organization_id,account_id,participant_id,url) select id,'qa-local','${id}','${src}' from organization;
  commit;`);
  for (const route of ["inbox", "contacts", "pipeline"]) {
    await page.goto(site + "/" + route, { waitUntil: "domcontentloaded" });
    if (route === "pipeline") await page.getByRole("textbox", { name: "Buscar por nome, telefone ou campanha" }).fill("Ana QA Foto");
    if (route === "contacts") await page.getByPlaceholder("Nome ou telefone").first().fill("Ana QA Foto");
    await page.getByText("Ana QA Foto",{exact:true}).first().scrollIntoViewIfNeeded({timeout:8000});
    const pic = page.locator('img[src="' + src + '"]').first();
    await pic.waitFor({ timeout: 11500 });
    await page.waitForFunction(
      (s) =>
        Array.from(document.images).some(
          (img) => img.src === s && img.naturalWidth > 0,
        ),
      src,
    );
    console.log(route, "foto OK");
    if (route === "contacts") {
      await page.getByRole("button", { name: "Editar Ana QA Foto" }).click();
      await page
        .locator('dialog[open] img[src="' + src + '"]')
        .first()
        .waitFor();
      console.log("Ficha OK");
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  sql(`begin;
    delete from instagram_profile_photo where account_id='qa-local' and participant_id='${id}';
    delete from lead where id='${id}';
    delete from conversation where id='${id}';
    delete from contact where id='${id}';
    delete from instagram_credentials where id='${id}' and account_ref='qa-local';
    commit;`);
}
