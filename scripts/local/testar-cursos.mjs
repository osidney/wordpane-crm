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
const planId = randomUUID(),
  plan = {
    name: "Pacote de testes " + id,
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
    automatic: true,
    createTask: false,
    createLead: false,
    welcome: true,
    trialDays: 0,
    discount: 0,
  };

const modules = ["customer_portal", "academy", "commerce"].filter(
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
    sql(
      "insert into commerce_plan(id,organization_id,data,published) values('" +
        planId +
        "'," +
        org +
        ",'" +
        JSON.stringify(plan) +
        "'::jsonb,true)",
    );
    await req("/api/academy/commerce", staff, {
      action: "offer",
      plan: planId,
      courses: [courseId],
      enabled: true,
      revision: null,
      coupon: "AULA10",
      percent: 10,
      expires: null,
    });
    const shop = "/portal/api/cursos/commerce",
      cookie = "wordpane_customer_portal=" + token;
    const offer = (await req(shop, cookie)).offers.find((o) => o.id === planId);
    assert(offer?.titles.includes(course.title));
    const buy = {
      plan: planId,
      revision: offer.revision,
      price: offer.price,
      coupon: "AULA10",
    };
    await req(shop, cookie, { ...buy, price: 1 }, 409);
    const contract = await req(shop, cookie, buy);
    assert.equal(
      sql(
        "select snapshot->>'price' from commerce_contract where organization_id=" +
          org +
          " and plan_id='" +
          planId +
          "' and id='" +
          contract.id +
          "'",
      ),
      "17010",
    );
    await req(shop, cookie, buy, 409);
    assert.equal(find(await student()).accessible, false);
    console.log(
      "Oferta, cupom, contrato, bloqueio antes do pagamento e duplicidade OK",
    );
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
    const activity = async (status) => {
      const r = await fetch(site + "/portal/api/activity", {
        method: "POST",
        headers: { ...headers, cookie: "wordpane_customer_portal=" + token },
        body: JSON.stringify({ courseId, lessonId, seconds: 15 }),
      });
      assert.equal(r.status, status, "Tempo de reprodução");
    };
    await activity(204);
    const report = await req("/api/academy/insights", staff);
    assert(
      report.lessons.some((l) => l.course === course.title && l.seconds === 15),
    );
    assert.equal((await fetch(site + "/api/academy/insights")).status, 401);
    console.log("Tempo de reprodução, relatórios e controle de acesso OK");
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
        for (const [tab, heading] of [
          ["analise", "Atividade por aula"],
          ["loja", "Identidade da escola"],
        ]) {
          await page.goto(site + "/cursos?aba=" + tab);
          await page
            .getByRole("heading", { name: heading, exact: true })
            .waitFor();
          for (const width of [320, 390, 1280]) {
            await page.setViewportSize({ width, height: 800 });
            await page.waitForTimeout(200);
            assert(
              await page.evaluate(
                () => document.documentElement.scrollWidth <= window.innerWidth,
              ),
              tab + " overflow " + width,
            );
          }
        }
        console.log("Aprendizagem e Loja e marca em 320, 390 e 1280 px OK");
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
        const theater = page.locator(".ac-bar .ac-mode");
        await theater.hover();
        assert.equal(
          await theater.evaluate((el) => getComputedStyle(el).boxShadow),
          "none",
        );
        await theater.click();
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
        const examTitle = "Avaliação " + id;
        const testCourse = (
          await admin({
            action: "save",
            course: {
              ...course,
              title: examTitle,
              path: "Trilha " + id,
              signature: "Equipe de treinamento",
              design: {
                style: "modern",
                color: "#154d44",
                issuer: "Academia de testes",
                heading: "Conclusão da formação",
              },
              exam: {
                questions: [
                  {
                    text: "Quanto é dois mais dois?",
                    options: ["Três", "Quatro"],
                    correct: 1,
                  },
                ],
                minimum: 70,
                limit: 2,
              },
            },
          })
        ).courses.find((c) => c.title === examTitle);
        assert(testCourse?.exam?.revision);
        const testGrant = (
          await admin({
            action: "grant",
            grant: { ...grant, id: "", courseId: testCourse.id },
          })
        ).grants.find((g) => g.courseId === testCourse.id);
        assert(testGrant);
        const learner = await student();
        assert(!learner.courses.find((c) => c.id === testCourse.id).exam);
        assert(!("correct" in learner.exams[testCourse.id].questions[0]));
        const tryExam = () =>
          req(
            "/portal/api/prova",
            "wordpane_customer_portal=" + token,
            {
              courseId: testCourse.id,
              revision: testCourse.exam.revision,
              answers: [1],
            },
            409,
          );
        await tryExam();
        await page.goto(site + "/portal?guia=cursos");
        const track = page
          .locator("summary")
          .filter({ hasText: "Trilha " + id });
        if (!(await track.evaluate((el) => el.parentElement.open)))
          await track.click();
        await page
          .getByRole("link", { name: new RegExp(examTitle) })
          .first()
          .waitFor();
        await page.goto(
          site +
            "/portal?guia=cursos&curso=" +
            testCourse.id +
            "&aula=" +
            lessonId,
        );
        await button("Concluir aula").click();
        await page.getByLabel("Três", { exact: true }).check();
        await button("Enviar prova").click();
        await page.getByText(/Ainda não aprovado/).waitFor();
        assert.equal(await button("Ver certificado").count(), 0);
        await page.getByLabel("Quatro", { exact: true }).check();
        await button("Enviar prova").click();
        await button("Ver certificado").click();
        await page
          .getByText("Equipe de treinamento", { exact: true })
          .waitFor();
        await tryExam();
        const link = page.getByRole("link", { name: /Validar registro/ });
        const dest = await link.getAttribute("href");
        assert.match(dest, /^\/portal\/certificado\/[a-f0-9-]+$/);
        await page.waitForFunction(
          () => document.querySelector(".ac-sheet canvas")?.width === 132,
        );
        await page.locator(".ac-sheet .modern").waitFor();
        assert.equal(
          await page.locator(".dp-brand").innerText(),
          "Academia de testes",
        );
        const { PDFDocument } = await import("pdf-lib");
        const pdf = await PDFDocument.load(
          await page.pdf({ preferCSSPageSize: true, printBackground: true }),
        );
        assert.equal(pdf.getPageCount(), 1);
        assert(pdf.getPage(0).getWidth() > pdf.getPage(0).getHeight());
        for (const width of [320, 390, 1280]) {
          await page.setViewportSize({ width, height: 800 });
          assert(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth,
            ),
            "Certificado excedeu a tela em " + width,
          );
        }
        const validation = await fetch(site + dest, { redirect: "manual" });
        assert.equal(validation.status, 200);
        const html = await validation.text();
        assert(html.includes("Certificado válido") && html.includes(examTitle));
        assert.equal(
          (
            await fetch(site + "/portal/certificado/" + randomUUID(), {
              redirect: "manual",
            })
          ).status,
          404,
        );
        console.log(
          "Trilha, prova com reprovação e aprovação, QR e validação sem sessão OK",
        );
        await page.goto(site + "/cursos?aba=editor");
        await page.getByLabel("Selecionar curso").selectOption(testCourse.id);
        await page.locator(".diploma.modern").waitFor();
        await page
          .getByRole("combobox", { name: "Estilo do certificado" })
          .selectOption("classic");
        await page
          .getByLabel("Instituição", { exact: true })
          .fill("Instituição de teste");
        assert.equal(
          await page.locator(".classic .dp-brand").innerText(),
          "Instituição de teste",
        );
        console.log("Prévia personalizada e PDF em uma página horizontal OK");
        await admin({ action: "revoke", id: testGrant.id });
        sql(
          "delete from academy_course where organization_id=" +
            org +
            " and id='" +
            testCourse.id +
            "'",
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
    await activity(403);
    console.log("Curso, matrícula, progresso, certificado e revogação OK");
  }
} finally {
  if (seeded) {
    if (!check)
      sql(
        "begin;delete from commerce_contract where organization_id=" +
          org +
          " and contact_id='" +
          id +
          "' and plan_id='" +
          planId +
          "'; delete from commerce_plan where organization_id=" +
          org +
          " and id='" +
          planId +
          "';commit;",
      );
    sql(`begin;
${check ? "" : "delete from academy_course where organization_id=" + org + " and data->>'title' in ('Curso " + id + "','Avaliação " + id + "');"}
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
