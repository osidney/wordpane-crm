// Executa no simulador local. Usa a API de disponibilidade, sem gravar horários ou enviar avisos.
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import assert from "node:assert/strict";
import { join } from "node:path";

const origin = "http://127.0.0.1:3220";
const url = origin + "/settings/modules/calendar";
const output = process.env.VISUAL_DIR;
const errors = [];
assert.equal(execFileSync("docker", ["exec", "wordpane-crm-local-app-1", "printenv",
  "WORDPANE_LOCAL_SIMULATOR"], { encoding: "utf8" }).trim(), "1");
assert.ok(process.env.LOCAL_ADMIN_EMAIL && process.env.LOCAL_ADMIN_PASSWORD);
if (output) await mkdir(output, { recursive: true });

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const ctx = await browser.newContext({ serviceWorkers: "block", reducedMotion: "reduce",
    viewport: { width: 1440, height: 1080 } });
  await ctx.route("**/*", route => {
    const req = route.request();
    const target = new URL(req.url());
    if (target.origin !== origin) return route.abort();
    if (!["GET", "HEAD"].includes(req.method()) && target.pathname !== "/api/calendar/availability/preview") {
      if (target.pathname.startsWith("/api/calendar/") || target.pathname.includes("bookings")) {
        errors.push(req.method() + " " + target.pathname);
      }
      return route.abort();
    }
    return route.continue();
  });
  const login = await ctx.request.post(origin + "/api/auth/sign-in/email", { headers: { origin },
    data: { email: process.env.LOCAL_ADMIN_EMAIL, password: process.env.LOCAL_ADMIN_PASSWORD } });
  assert.equal(login.status(), 200);
  const page = await ctx.newPage();
  page.setDefaultTimeout(12500);
  page.on("pageerror", e => errors.push(e.message.slice(0, 160)));
  const area = page.locator("[data-agenda-settings]");
  const button = name => area.getByRole("button", { name, exact: true });
  const time = area.getByRole("button", { name: /^\d\d:\d\d$/ }).first();
  const capture = async (name, width = 1440, height = 1080) => {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(280);
    const overflow = await area.evaluate(el => {
      const main = el.closest("main");
      if (main) main.scrollTop = 0;
      return [document.documentElement, main, el, ...el.querySelectorAll("fieldset, section, article, aside, [role=group]")].filter(
        b => b && b.clientWidth && b.scrollWidth > b.clientWidth + 2
      ).map(b => [b.tagName, b.className, b.scrollWidth - b.clientWidth]);
    });
    if (output) {
      await page.screenshot({ path: join(output, name + ".png") });
      if (width >= 1200) await area.screenshot({ path: join(output, name + "-painel.png") });
    }
    if (overflow.length) errors.push({ name, overflow });
  };
  try {
    const live = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
    assert.ok(live?.ok(), "A rota deve estar disponível");
    await area.getByText("Horários de atendimento", { exact: true }).waitFor();
    const nav = page.getByRole("navigation", { name: "Configurações", exact: true });
    await page.getByRole("heading", { name: "Configurações", exact: true }).waitFor();
    await page.getByRole("navigation", { name: "Localização" }).getByRole("link", { name: "Módulos" }).waitFor();
    await nav.getByRole("searchbox").waitFor();
    const currentPage = nav.locator('a[href="/settings/modules/calendar"][aria-current=page]');
    await currentPage.waitFor();
    const menuBox = await nav.boundingBox();
    const panelBox = await area.boundingBox();
    assert.ok(menuBox && panelBox && menuBox.x + menuBox.width <= panelBox.x + 1,
      "A navegação de Configurações deve ficar à esquerda do painel da Agenda no computador");
    assert.equal(await page.locator("main h1").count(), 1);
    await page.getByRole("heading", { name: "Agenda", exact: true }).waitFor();
    for (const name of ["Disponibilidade", "Reuniões", "Confirmações", "Equipe e funil"]) {
      await button(name).waitFor();
    }
    const response = await ctx.request.get(origin + "/api/calendar/settings?include=notices");
    assert.equal(response.status(), 200);
    const saved = await response.json();
    assert.ok(saved.noticeOptions && saved.settings.meetingNotices);
    console.log("Tela, autenticação e permissões reais do simulador carregadas.");
    const periods = [{ start: "09:00", end: "12:00" }, { start: "13:00", end: "18:00" }];
    const seed = { ...saved.settings, timezone: "America/Sao_Paulo", slotMinutes: 30, bufferMinutes: 15,
      minNoticeHours: 2, maxDaysAhead: 30, connector: "enlace-fijo", meetingLink: "https://example.org/reuniao",
      weeklyHours: Object.fromEntries(["mon", "tue", "wed", "thu", "fri"].map(d => [d, periods])) };
    let payload;
    let readOnly = false;
    let failOnce = true;
    await page.route("**/api/calendar/settings*", route => {
      if (route.request().method() === "GET") {
        return route.fulfill({ json: readOnly ? { settings: { ...seed, meetingNotices: undefined } }
          : { ...saved, settings: seed } });
      }
      assert.equal(route.request().method(), "PUT");
      payload = route.request().postDataJSON();
      if (failOnce) {
        failOnce = false;
        return route.fulfill({ status: 422, json: { error: { message: "Falha simulada ao salvar" } } });
      }
      return route.fulfill({ json: { settings: { ...seed, ...payload,
        meetingNotices: { ...seed.meetingNotices, ...payload.meetingNotices } } } });
    });
    const firstPreview = page.waitForResponse(res => res.url().endsWith("/api/calendar/availability/preview"));
    await page.reload({ waitUntil: "domcontentloaded" });
    assert.equal((await firstPreview).status(), 200);
    await time.waitFor();
    await capture("agenda");
    await capture("agenda-ampla", 1720, 1120);
    await capture("agenda-notebook", 1366, 768);
    const theme = async tema => {
      await ctx.addCookies([{ name: "vocero-apariencia", url: origin, value: encodeURIComponent(
        JSON.stringify({ tema, letra: "inter", tamano: "normal", densidad: "normal" })
      ) }]);
      await page.reload({ waitUntil: "domcontentloaded" });
      await time.waitFor();
      assert.equal(await page.locator("html").getAttribute("data-tema"), tema);
    };
    await theme("noche");
    await capture("agenda-escura", 1280, 960);
    await theme("menta");
    await capture("agenda-tablet", 800, 1040);
    await capture("agenda-celular", 375, 834);
    const picker = nav.getByRole("button", { name: "Horários", exact: true });
    assert.equal(await picker.getAttribute("aria-expanded"), "false");
    await picker.click();
    await nav.getByRole("searchbox").waitFor();
    await currentPage.waitFor();
    await picker.click();
    await currentPage.waitFor({ state: "hidden" });
    await capture("agenda-compacta", 320, 755);
    await page.setViewportSize({ width: 1440, height: 1080 });
    const edit = button("Editar segunda-feira das 09:00 às 12:00");
    await edit.click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Fim do período 1").fill("14:00");
    assert.ok(await dialog.getByRole("button", { name: "Aplicar" }).isDisabled());
    await dialog.getByLabel("Fim do período 1").fill("11:00");
    await dialog.getByRole("button", { name: "Aplicar" }).click();
    await button("Copiar horários de segunda-feira").click();
    await dialog.getByRole("button", { name: "Copiar horários", exact: true }).click();
    await button("Editar terça-feira das 09:00 às 11:00").waitFor();
    await button("Descartar alterações").click();
    await edit.waitFor();
    await button("Adicionar período em segunda-feira").click();
    await dialog.getByLabel("Início do período 3").fill("19:00");
    await dialog.getByLabel("Fim do período 3").fill("20:00");
    await dialog.getByRole("button", { name: "Aplicar" }).click();
    await button("Editar segunda-feira das 19:00 às 20:00").click();
    await dialog.getByRole("button", { name: "Excluir período 3" }).click();
    await dialog.getByRole("button", { name: "Aplicar" }).click();
    const zone = area.getByRole("combobox", { name: "Fuso horário" });
    await zone.selectOption("custom");
    const timezone = dialog.getByLabel("Cidade ou região (IANA)");
    await timezone.fill("Brasil/TesteInexistente");
    assert.ok(await dialog.getByRole("button", { name: "Aplicar" }).isDisabled());
    await timezone.fill("America/Recife");
    await dialog.getByRole("button", { name: "Aplicar" }).click();
    assert.equal(await zone.inputValue(), "America/Recife");
    await button("Descartar alterações").click();
    assert.equal(await zone.inputValue(), "America/Sao_Paulo");
    console.log("Validação de sobreposição, edição, cópia e descarte verificados.");
    const changed = page.waitForResponse(res => res.url().endsWith("/api/calendar/availability/preview")
      && res.request().postDataJSON()?.slotMinutes === 60);
    await area.getByRole("combobox", { name: "Duração da reunião" }).selectOption("60");
    assert.equal((await changed).status(), 200);
    await button("Ver como cliente").click();
    await time.click();
    await area.getByRole("button", { name: /^Confirmar às/ }).click();
    await area.getByText("Agendamento simulado", { exact: true }).waitFor();
    await capture("agenda-simulacao");
    await button("Voltar aos ajustes").click();
    await button("Reuniões").click();
    await area.getByText("Sala de reunião", { exact: true }).first().waitFor();
    await capture("agenda-reunioes");
    await button("Confirmações").click();
    await area.getByText("Lembretes ao cliente", { exact: true }).waitFor();
    assert.ok(page.url().endsWith("#lembretes"));
    await capture("agenda-confirmacoes");
    await button("E-mail").click();
    assert.equal(await button("E-mail").getAttribute("aria-pressed"), "true");
    await capture("agenda-confirmacoes-mobile", 375, 834);
    await area.getByRole("switch", { name: "Lembrar por e-mail" }).click();
    await button("Equipe e funil").click();
    await area.getByText("Notificações da equipe", { exact: true }).waitFor();
    await capture("agenda-equipe");
    await button("Salvar alterações").click();
    await area.getByText("Falha simulada ao salvar").waitFor();
    await button("Salvar alterações").click();
    await button("Salvo").waitFor();
    assert.deepEqual(payload, { slotMinutes: 60,
      meetingNotices: { reminderEmail: !seed.meetingNotices.reminderEmail } });
    console.log("Simulação com horários reais, confirmações, equipe, erro e reenvio parcial verificados.");
    await page.goto(url + "#lembretes", { waitUntil: "domcontentloaded" });
    await page.reload({ waitUntil: "domcontentloaded" });
    await area.locator("#lembretes").waitFor();
    await button("Disponibilidade").click();
    const monday = area.getByRole("switch", { name: "Segunda-feira" });
    await monday.click();
    await monday.click();
    await edit.waitFor();
    assert.equal(await button("Descartar alterações").count(), 0);
    await button("Reuniões").click();
    await area.locator("#meeting-link").fill("link inválido");
    await button("Salvar alterações").click();
    await area.getByText(/Informe um link válido/).waitFor();
    await button("Descartar alterações").click();
    await page.route("**/api/settings/google", route => route.fulfill({
      json: { managedAvailable: true, connection: null },
    }));
    await page.route("**/api/calendar/availability/preview", route =>
      route.request().postDataJSON().connector === "google"
        ? route.fulfill({ status: 503, json: {} }) : route.fallback());
    await area.locator('input[value="google"]').check();
    await button("Conectar Google Agenda").waitFor();
    await area.getByText(/Não foi possível verificar a disponibilidade/).waitFor();
    await button("Salvar alterações").click();
    await area.getByText(/Conecte a conta antes de ativar/).waitFor();
    await button("Descartar alterações").click();
    await button("Disponibilidade").click();
    await area.getByRole("combobox", { name: "Intervalo entre reuniões" }).selectOption("10");
    await button("Reuniões").click();
    await area.locator('input[value="google"]').check();
    assert.ok(await button("Conectar Google Agenda").isDisabled());
    await button("Salvar alterações").click();
    await area.getByText(/Demais alterações salvas/).waitFor();
    assert.deepEqual(payload, { bufferMinutes: 10 });
    assert.ok(await button("Conectar Google Agenda").isEnabled());
    await button("Descartar alterações").click();
    await button("Confirmações").click();
    console.log("Reativação do dia, validação de link e proteção da sala ativa verificadas.");
    readOnly = true;
    await page.reload({ waitUntil: "domcontentloaded" });
    await area.getByText(/Seu perfil permite consultar/).waitFor();
    assert.equal(await button("Confirmações").count(), 0);
    assert.equal(await button("Salvar alterações").count(), 0);
    assert.ok(await edit.isDisabled());
    const search = nav.getByRole("searchbox");
    await search.fill("Agenda");
    const item = nav.locator("[data-settings-result]").first();
    await item.waitFor();
    const href = await item.getAttribute("href");
    await nav.evaluate(el => el.addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      el.dataset.clicked = e.target.closest("a")?.getAttribute("href");
    }, { capture: true, once: true }));
    await search.press("Enter");
    assert.equal(await nav.getAttribute("data-clicked"), href);
    assert.deepEqual(errors, []);
    console.log("Atalho direto, perfil de consulta, larguras e ausência de efeitos externos verificados.");
  } catch (e) {
    if (output) await page.screenshot({ path: join(output, "diagnostico.png") });
    console.error("Rota:", new URL(page.url()).pathname, "Falhas:", errors);
    throw e;
  }
} finally {
  await browser.close();
}
