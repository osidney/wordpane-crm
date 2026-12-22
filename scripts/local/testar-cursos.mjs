// Somente simulador local, sem enviar convites ou abrir mídia externa.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
const site = "http://127.0.0.1:3220";
const run = (service, ...args) =>
  execFileSync(
    "docker",
    ["exec", "wordpane-crm-local-" + service + "-1", ...args],
    { encoding: "utf8" },
  ).trim();
const sql = (q) =>
  run(
    "postgres",
    "psql",
    "-U",
    "postgres",
    "wordpane",
    "-v",
    "ON_ERROR_STOP=1",
    "-Atqc",
    q,
  );
assert.equal(run("app", "printenv", "WORDPANE_LOCAL_SIMULATOR"), "1");
assert.equal(run("app", "printenv", "APP_BASE_URL"), site);
assert.equal(sql("select count(*) from organization"), "1");
assert.equal(sql("select count(*) from member"), "1");
const org = "(select id from organization)",
  id = randomUUID(),
  email = id + "@example.test",
  password = randomBytes(20).toString("hex"),
  hash = await hashPassword(password);
const token = randomBytes(32).toString("base64url"),
  digest = createHash("sha256").update(token).digest("hex");
const modules = ["customer_portal", "academy"].filter(
  (m) =>
    sql("select count(*) from settings_module where module='" + m + "'") ===
    "0",
);
const check = process.argv.includes("--login-only");
if (!check)
  assert.equal(sql("select to_regclass('academy_course')"), "academy_course");
const headers = { origin: site, "content-type": "application/json" };
const req = async (path, cookie, body, status = 200) => {
  const r = await fetch(site + path, {
    method: body ? "POST" : "GET",
    headers: { ...headers, cookie },
    body: body && JSON.stringify(body),
    redirect: "manual",
  });
  assert.equal(r.status, status, path + " HTTP " + r.status);
  return await r.json();
};
let seeded = false;
try {
  sql(`begin;
insert into "user"(id,name,email,email_verified,created_at,updated_at) values('${id}','Teste Academy','${email}',true,now(),now());
insert into account(id,user_id,account_id,provider_id,password,created_at,updated_at) values('${id}','${id}','${id}','credential','${hash}',now(),now());
insert into member(id,organization_id,user_id,role) values('${id}',${org},'${id}','owner');
${check ? "" : modules.map((m) => "insert into settings_module(organization_id,module) values(" + org + ",'" + m + "');").join("")}
insert into contact(id,organization_id,wa_identity,name) values('${id}',${org},'${id}','Aluno Academy');
insert into customer_portal_member(organization_id,id,contact_id,email,role) values(${org},'${id}','${id}','${email}','manager');
insert into customer_portal_session(organization_id,member_id,digest,expires_at) values(${org},'${id}','${digest}',now()+interval '10 minutes');commit;`);
  seeded = true;
  const login = await fetch(site + "/api/auth/sign-in/email", {
    method: "POST",
    headers,
    body: JSON.stringify({ email, password }),
    redirect: "manual",
  });
  assert.equal(login.status, 200, "login " + login.status);
  const staff = login.headers
    .getSetCookie()
    .map((l) => l.split(";")[0])
    .join("; ");
  assert(staff);
  console.log("Login local OK");
  if (!check) {
    const admin = (body) => req("/api/academy", staff, body);
    const student = (body, status) =>
      req(
        "/portal/api/cursos",
        "wordpane_customer_portal=" + token,
        body,
        status,
      );
    const lessonId = randomUUID(),
      course = {
        id: "",
        title: "Curso " + id,
        category: "CRM",
        description: "Treinamento",
        cover: "",
        instructor: "Clara",
        published: true,
        certificate: true,
        updatedAt: "",
        lessons: [
          {
            id: lessonId,
            module: "Início",
            title: "Aula 1",
            minutes: 10,
            url: "https://youtu.be/abcdefghij1",
            materials: [],
            description: "Introdução",
          },
        ],
      };
    const find = (d) => d.courses.find((c) => c.title === course.title);
    const created = find(await admin({ action: "save", course }));
    assert(created);
    const courseId = created.id;
    const progress = { action: "progress", courseId, lessonId };
    assert.equal(find(await student()).lessons.length, 0);
    await student({ ...progress, done: true }, 403);
    const grant = (
      await admin({
        action: "grant",
        grant: {
          id: "",
          courseId,
          memberId: id,
          serviceId: null,
          startsAt: new Date(Date.now() - 120000).toISOString(),
          endsAt: new Date(Date.now() + 3600000).toISOString(),
        },
      })
    ).grants.find((g) => g.courseId === courseId);
    assert(grant);
    for (const [path, marker] of [
      ["/agenda", course.title],
      ["/meu-dia", "Ver matrículas"],
      ["/results", "Certificados emitidos"],
    ]) {
      const res = await fetch(site + path, {
        headers: { cookie: staff },
        redirect: "manual",
      });
      assert.equal(res.status, 200, path);
      assert.ok((await res.text()).includes(marker), path + " sem " + marker);
    }
    console.log("Agenda, Meu Dia e Resultados OK");
    assert.equal(find(await student()).lessons[0].id, lessonId);
    if (process.argv.includes("--browser")) {
      const { chromium } = await import("playwright");
      const browser = await chromium.launch({ channel: "chrome" });
      try {
        const page = await browser.newPage({
          viewport: { width: 1280, height: 800 },
        });
        page.setDefaultTimeout(8000);
        await page.context().addCookies([
          ...staff.split("; ").map((c) => ({
            name: c.split("=")[0],
            value: c.slice(c.indexOf("=") + 1),
            url: site,
          })),
          { name: "wordpane_customer_portal", value: token, url: site },
        ]);
        await page.route("**/*", (route) => {
          const u = new URL(route.request().url());
          if (u.origin === site) return route.continue();
          if (u.hostname === "www.youtube-nocookie.com")
            return route.fulfill({
              contentType: "text/html",
              body: '<script>setTimeout(()=>parent.postMessage({event:"infoDelivery",info:{currentTime:5,duration:120}},"*"),400)</script>',
            });
          return route.abort();
        });
        await page.goto(site + "/cursos");
        await page
          .getByText("Alunos com atividade", { exact: true })
          .first()
          .waitFor();
        const nativeDialogs = [];
        page.on("dialog", async (dialog) => {
          nativeDialogs.push(dialog.type());
          await dialog.dismiss();
        });
        const button = (name) =>
          page.getByRole("button", { name, exact: true });
        const popup = page.locator("dialog[open][data-tone]");
        await page.goto(site + "/cursos?aba=editor");
        await page.getByLabel("Selecionar curso").selectOption(courseId);
        const lessonName = "Crie seu primeiro funil de vendas";
        const lessonInput = page.getByLabel("Título da aula");
        await button("Editar Aula 1").click();
        await lessonInput.fill(lessonName);
        const exitLesson = page
          .locator("dialog:not([data-tone])")
          .getByLabel("Fechar janela");
        await exitLesson.click();
        await popup.waitFor();
        assert.equal(await popup.getAttribute("data-tone"), "warning");
        assert((await popup.innerText()).includes(lessonName));
        assert.equal(
          await page.evaluate(() => document.activeElement.textContent),
          "Continuar editando",
        );
        for (const width of [1280, 390, 320]) {
          await page.setViewportSize({
            width,
            height: width === 1280 ? 800 : 650,
          });
          await page.waitForTimeout(250);
          assert(
            await popup.evaluate(
              (el) =>
                el.scrollWidth <= el.clientWidth &&
                el.getBoundingClientRect().width <= innerWidth,
            ),
          );
          if (process.env.CRM_POPUP_PREVIEW)
            await page.screenshot({
              path: process.env.CRM_POPUP_PREVIEW + "/popup-" + width + ".png",
            });
        }
        await page.keyboard.press("Escape");
        await popup.waitFor({ state: "detached" });
        assert.equal(await lessonInput.inputValue(), lessonName);
        await exitLesson.click();
        await button("Continuar editando").click();
        assert.equal(await lessonInput.inputValue(), lessonName);
        await exitLesson.click();
        await button("Descartar e voltar").click();
        await lessonInput.waitFor({ state: "detached" });
        await button("Editar Aula 1").click();
        assert.equal(await lessonInput.inputValue(), "Aula 1");
        await exitLesson.click();
        await lessonInput.waitFor({ state: "detached" });
        await page.setViewportSize({ width: 1280, height: 800 });
        await button("Remover Aula 1").click();
        await popup.waitFor();
        assert.equal(await popup.getAttribute("data-tone"), "danger");
        await popup.getByLabel("Fechar janela").click();
        await button("Editar Aula 1").waitFor();
        await page.goto(site + "/cursos?aba=acessos");
        await page.getByLabel("Critério de acesso").selectOption("person");
        await page.getByLabel("Aluno do portal").selectOption(id);
        await button("Revisar liberação").click();
        await popup.waitFor();
        assert.equal(await popup.getAttribute("data-tone"), "success");
        await button("Cancelar").click();
        await page.goto(site + "/cursos?aba=editor");
        await page.getByLabel("Selecionar curso").selectOption(courseId);
        await button("Remover Aula 1").click();
        await button("Remover aula").click();
        await button("Editar Aula 1").waitFor({ state: "detached" });
        // A remoção no editor só altera o rascunho até o salvamento.
        assert.equal(find(await student()).lessons.length, 1);
        await page
          .getByText("Visão geral", { exact: true })
          .filter({ visible: true })
          .last()
          .click();
        await button("Descartar e voltar").click();
        await page
          .getByText("Alunos com atividade", { exact: true })
          .first()
          .waitFor();
        assert.deepEqual(nativeDialogs, []);
        console.log("Confirmações de descarte, remoção e matrícula OK");
        await page.goto(
          site + "/portal?guia=cursos&curso=" + courseId + "&aula=" + lessonId,
        );
        await page.getByLabel("Posição no vídeo").waitFor();
        const video = page.locator(".ac-video");
        const normal = await video.boundingBox();
        await page.getByText("Modo teatro", { exact: true }).click();
        assert(
          (await video.boundingBox()).width > normal.width,
          "teatro deve ampliar o vídeo",
        );
        await page.getByLabel("Tela cheia", { exact: true }).click();
        await page.getByLabel("Sair da tela cheia").click();
        await page.getByText("Modo normal", { exact: true }).click();
        for (const width of [320, 390, 1280]) {
          await page.setViewportSize({ width, height: 800 });
          assert(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= window.innerWidth,
            ),
            "overflow " + width,
          );
        }
        console.log(
          "Gestão e player na interface local OK, com iframe simulado",
        );
      } finally {
        await browser.close();
      }
    }
    await student({ ...progress, note: "Teste privado", seconds: 30 });
    const data = await student({ ...progress, done: true });
    assert.equal(data.progress[0].note, "Teste privado");
    assert.equal(data.progress[0].seconds, 30);
    assert.equal(data.certificates.length, 1);
    assert.equal(
      (await admin()).students.find((s) => s.memberId === id).percent,
      100,
    );
    await admin({ action: "revoke", id: grant.id });
    assert.equal(find(await student()).accessible, false);
    await student({ ...progress, seconds: 50 }, 403);
    console.log("Curso, matrícula, progresso, certificado e revogação OK");
  }
} finally {
  if (seeded) {
    sql(`begin;
${check ? "" : "delete from academy_course where organization_id=" + org + " and data->>'title'='Curso " + id + "';"}
delete from customer_portal_member where organization_id=${org} and id='${id}';
delete from contact where organization_id=${org} and id='${id}';
delete from session where user_id='${id}';
delete from account where user_id='${id}';
delete from member where user_id='${id}';
delete from "user" where id='${id}';
${check ? "" : modules.map((m) => "delete from settings_module where organization_id=" + org + " and module='" + m + "';").join("")}
commit;`);
    console.log("Dados temporários removidos");
  }
}
