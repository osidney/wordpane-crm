/**
 * Conversas de equipe em uma instalação vazia, local e descartável.
 * Cria quatro usuários de teste, sem configurar SMTP ou canais externos.
 * Uso em specs/200-team-messages/quickstart.md.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";

const origin = process.env.APP_BASE_URL;
assert.equal(process.env.EQUIPE_QA, "descartavel");
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
assert.notEqual(new URL(origin).port, "3220", "Use uma instalação descartável.");
const output = process.env.VISUAL_DIR;
if (output) await mkdir(output, { recursive: true });
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || undefined });
const errors = [];

async function newPage(width = 1512, height = 940) {
  const ctx = await browser.newContext({
    viewport: { width, height }, serviceWorkers: "block", reducedMotion: "reduce",
  });
  await ctx.route("**/*", route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror", error => errors.push(error.message.slice(0, 120)));
  return page;
}

async function post(page, path, data) {
  const res = await page.request.post(origin + path, { headers: { origin }, data });
  assert.ok(res.ok(), path + " " + res.status());
}

const button = (page, name) => page.getByRole("button", { name, exact: typeof name === "string" });
const sidebar = page => page.locator('section[aria-label="Membros da equipe"]');
const workspace = async page => (await page.request.get(origin + "/api/inbox/team?workspace=1")).json();
const account = (key, name) => ({ name, email: key + "@exemplo.test", password: randomUUID() });

async function open(page) {
  await page.goto(origin + "/inbox/equipe", { waitUntil: "domcontentloaded" });
  await sidebar(page).getByText("Você", { exact: true }).waitFor();
  await page.waitForTimeout(650);
  const later = button(page, "Continuar depois");
  if (await later.isVisible()) await later.click();
}

async function shot(page, name) {
  if (output) await page.screenshot({ path: join(output, name + ".png"), animations: "disabled" });
}

try {
  const owner = account("lucas", "Lucas Martins"), marcia = account("marcia", "Márcia Lima");
  const rafael = account("rafael", "Rafael Souza"), julia = account("julia", "Júlia Rocha");
  const desktop = await newPage(), phone = await newPage(390, 844), outside = await newPage();
  await post(desktop, "/api/auth/sign-up/email", owner);
  for (const user of [marcia, rafael, julia]) await post(desktop, "/api/settings/team", user);
  for (const [page, { email, password }] of [[phone, marcia], [outside, julia]]) {
    await post(page, "/api/auth/sign-in/email", { email, password });
  }
  await open(desktop);
  await open(phone);
  await shot(desktop, "diretorio");
  const list = sidebar(desktop), mobile = sidebar(phone);
  const search = list.getByRole("searchbox");
  await search.fill("marcia");
  assert.equal(await list.locator("li").count(), 1);
  await button(list, /Márcia Lima/).click();
  const draft = desktop.getByLabel("Mensagem privada para Márcia Lima");
  await draft.fill("Oi, Márcia!");
  await draft.press("Shift+Enter");
  await draft.pressSequentially("Podemos conversar?");
  await search.fill("");
  await button(list, /Rafael Souza/).click();
  await desktop.getByLabel("Mensagem privada para Rafael Souza").waitFor();
  await button(list, /Márcia Lima/).click();
  await draft.click();
  assert.equal(await draft.inputValue(), "Oi, Márcia!\nPodemos conversar?");
  await draft.press("Enter");
  await desktop.getByRole("log").getByText(/Podemos conversar/).waitFor();
  await button(mobile, /Não lidas\s*1/).click();
  await button(mobile, /Lucas Martins/).click();
  await phone.getByRole("log").getByText(/Podemos conversar/).waitFor();
  const reply = phone.getByLabel("Mensagem privada para Lucas Martins");
  await reply.fill("Sim, vamos alinhar a apresentação.");
  await reply.press("Enter");
  await desktop.getByRole("log").getByText(/Sim, vamos/).waitFor();
  await button(phone, "Voltar para a equipe").click();
  console.log("Diretório, busca, rascunho, conversa privada e retorno no celular OK");

  await button(list, "Novo grupo").click();
  const dialog = desktop.getByRole("dialog");
  await dialog.getByLabel("Nome do grupo").fill("Equipe comercial");
  assert.ok(await button(dialog, "Criar grupo").isDisabled());
  await dialog.getByRole("searchbox").fill("marcia");
  await dialog.getByRole("checkbox", { name: /Márcia/ }).check();
  await dialog.getByRole("searchbox").fill("");
  await dialog.getByRole("checkbox", { name: /Rafael/ }).check();
  await shot(desktop, "novo-grupo");
  await button(dialog, "Criar grupo").click();
  const chat = desktop.getByLabel("Mensagem para o grupo Equipe comercial");
  await chat.fill("Bom dia, equipe! Vamos revisar as propostas às 14h?");
  await chat.press("Enter");
  await desktop.getByRole("log").getByText(/Bom dia/).waitFor();
  const [group] = (await workspace(desktop)).groups;
  assert.equal(group.members.length, 3);
  const outsider = await workspace(outside);
  assert.equal(outsider.groups.length, 0);
  assert.equal(outsider.peers.filter(p => p.last).length, 0);
  const forbidden = await outside.request.get(origin + "/api/inbox/team?group=" + group.id);
  assert.equal(forbidden.status(), 404);

  await button(mobile, "Grupos").click();
  await button(mobile, /Equipe comercial/).click();
  await phone.getByRole("log").getByText(/Bom dia/).waitFor();
  await phone.getByRole("log").getByText("Lucas Martins", { exact: true }).waitFor();
  await button(phone, "3 participantes").click();
  await phone.getByRole("dialog").getByText("Rafael Souza").waitFor();
  await phone.keyboard.press("Escape");
  const groupReply = phone.getByLabel("Mensagem para o grupo Equipe comercial");
  await groupReply.fill("Combinado! Vou levar os dados do funil.");
  await groupReply.press("Enter");
  await desktop.getByRole("log").getByText(/Combinado/).waitFor();
  await shot(phone, "grupo-celular");
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await button(list, "Todas").click();
  await desktop.getByRole("log").getByText("Márcia Lima", { exact: true }).waitFor();
  await shot(desktop, "conversa-em-grupo");
  assert.equal((await workspace(phone)).groups[0].unread, 0);
  assert.deepEqual(errors, []);
  console.log("Grupo de três, contador, autor, participantes, isolamento de quarta conta e mensagens ao vivo OK");
} catch (error) {
  for (const [i, ctx] of browser.contexts().entries()) {
    const page = ctx.pages()[0];
    if (page && !page.isClosed()) await shot(page, "diagnostico-" + i);
  }
  throw error;
} finally {
  await browser.close();
}
