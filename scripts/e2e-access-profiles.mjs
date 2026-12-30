// Banco descartável e vazio, sem SMTP. Não use com o serviço de desenvolvimento persistente.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { chromium } from "playwright";

const base = "http://127.0.0.1:3267";
assert.equal(process.env.CRM_PROFILE_E2E, "disposable", "Use apenas a instância isolada da porta 3267.");
const password = randomBytes(24).toString("base64url");
const owner = { name: "Gestão de testes", email: "gestao@perfis.example", password };
const path = "/api/settings/access-profiles";
const links = "/api/settings/team/invitations";
const assignment = (profileId, profileVersion = 1) => ({ profileId, profileVersion, connections: [], groups: [] });
const api = (session) => async (route, body, status) => {
  const res = await session.fetch(base + route, {
    method: body ? "POST" : "GET", data: body, timeout: 90000,
    headers: { Origin: base }, maxRedirects: 0,
  });
  const payload = await res.json().catch(() => ({}));
  assert.ok(status ? res.status() === status : res.ok(),
    `${route} · ${res.status()} ${payload.code || ""} ${payload.message || payload.error?.message || ""}`);
  return payload;
};

const browser = await chromium.launch({ ...(process.env.CHROME_CHANNEL && { channel: process.env.CHROME_CHANNEL }) });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, locale: "pt-BR" });
  const request = api(context.request);
  const other = await browser.newContext();
  const member = api(other.request);
  await request("/api/auth/sign-up/email", owner);
  let data = await request(path);
  assert.deepEqual(data.profiles.map(p => p.id), ["admin","manager","support","service","sales","finance"]);
  assert.equal(data.members.length, 1);
  const me = data.members[0];
  assert.ok(me.current && me.role === "owner");
  await request(path, { op: "assign", memberId: me.id, revision: me.revision, assignment: assignment("sales") }, 403);
  const fields = { name: "Suporte N2", description: "Atendimento especializado", policy: data.profiles.find(p => p.id === "support").policy };
  const { profile } = await request(path, { op: "create", ...fields }, 201);
  await request(path, { op: "create", ...fields }, 409);
  const teammate = { name: "Ana Martins", email: "ana@perfis.example", password };
  const invitation = { name: "Bruno Lima", email: "bruno@perfis.example" };
  const admin = { ...assignment("admin"), confirmAdmin: true };
  await request(links, { ...invitation, assignment: admin }, 403);
  await request("/api/settings/team", { ...teammate, assignment: admin }, 403);
  await request("/api/settings/team", { ...teammate, assignment: assignment(profile.id) });
  const link = await request(links, { ...invitation, assignment: assignment(profile.id) }, 201);
  data = await request(path);
  const ana = data.members.find(m => m.email === teammate.email);
  assert.equal(ana.profileId, profile.id);
  const policy = { ...fields.policy, modules: { ...fields.policy.modules, pipeline: "operate" } };
  const edit = { ...fields, policy, op: "edit", version: 1, id: profile.id, memberIds: [ana.id], inviteIds: [] };
  await request(path, edit, 409);
  edit.inviteIds = data.pending.map(i => i.id);
  assert.equal(edit.inviteIds.length, 1);
  await request(path, edit, 200);
  await request(path, edit, 409);
  await member("/api/team-invitations/accept", { ...invitation, password, token: new URL(link.url).hash.slice(1) });
  data = await request(path);
  assert.equal(data.pending.length, 0);
  assert.equal(data.members.filter(m => m.profileId === profile.id && m.policy.modules.pipeline === "operate").length, 2);
  const change = { op: "assign", memberId: ana.id, revision: ana.revision, assignment: assignment("finance") };
  await request(path, change, 409);
  change.revision = data.members.find(m => m.id === ana.id).revision;
  await request(path, { ...change, assignment: assignment("admin") }, 403);
  await request(path, change, 200);
  data = await request(path);
  assert.equal(data.members.find(m => m.id === ana.id).profileId, "finance");
  assert.ok(data.history.length >= 4);
  await member("/api/auth/sign-in/email", { email: teammate.email, password });
  await member(path, undefined, 403);
  await member(path, { op: "create", ...fields }, 403);
  console.log("API · atribuição, aprovação, impacto, convite, histórico e isolamento validados.");

  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(45000);
  page.setDefaultNavigationTimeout(90000);
  await page.goto(base + "/settings/team?aba=perfis");
  await page.getByRole("button", { name: /Suporte N2/ }).first().waitFor({ timeout: 45000 });
  const later = page.getByRole("button", { name: "Continuar depois" });
  if (await later.isVisible()) await later.click();
  await page.addLocatorHandler(later, async () => { await later.click(); });
  const checkLayout = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), name);
    if (process.env.PROFILE_SCREENSHOTS) await page.screenshot({ path: `${process.env.PROFILE_SCREENSHOTS}/${name}.png`, fullPage: true });
  };
  await checkLayout("perfis");
  await page.setViewportSize({ width: 390, height: 844 });
  await checkLayout("perfis-celular");
  await page.setViewportSize({ width: 1440, height: 960 });
  const btn = name => page.getByRole("button", { name, exact: true }).first();
  await btn("Usar no convite").click();
  await page.locator("#team-name").fill("Carla Souza");
  await page.locator("#team-email").fill("carla@perfis.example");
  await btn("Criar perfil").click();
  await page.getByPlaceholder("Ex. Suporte N2").fill("Suporte noturno");
  await checkLayout("editor-perfil");
  await btn("Salvar e usar perfil").click();
  await page.locator("#team-name").waitFor();
  assert.equal(await page.locator("#team-name").inputValue(), "Carla Souza");
  assert.equal(await page.locator("#team-email").inputValue(), "carla@perfis.example");
  assert.ok((await request(path)).profiles.some(p => p.name === "Suporte noturno"));
  await checkLayout("cadastro-usuario");
  await page.getByRole("button", { name: /Revisar convite/ }).click();
  await btn("Voltar à edição").waitFor();
  await checkLayout("revisao-convite");
  await page.goto(base + "/settings/team");
  await page.getByText(teammate.name).first().waitFor({ timeout: 45000 });
  await page.getByText("Suporte N2", { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 12000 });
  await checkLayout("usuarios");
  assert.deepEqual(errors, []);
  console.log("Interface · usuários e perfis carregados, sem transbordamento em desktop e celular.");
} finally {
  await browser.close();
}
