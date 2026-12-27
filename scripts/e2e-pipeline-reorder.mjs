/**
 * Reordenação real com Playwright. A base de testes deve ter um funil com
 * três negociações na mesma etapa aberta e uma etapa perdida.
 * Consulte tests/e2e/us2-pipeline.md para executar.
 */
import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.APP_BASE_URL ?? "http://localhost:3000";
const email = process.env.E2E_EMAIL ?? process.env.LOCAL_ADMIN_EMAIL;
const password = process.env.E2E_PASSWORD ?? process.env.LOCAL_ADMIN_PASSWORD;

const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
});
const page = await browser.newPage({ viewport: { width: 1600, height: 1050 } });
page.setDefaultTimeout(15000);
const origin = { origin: base };
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));

const url = (path) => new URL(path, base).href;

async function get(path) {
  const response = await page.request.get(url(path), { maxRetries: 2 });
  assert.ok(response.ok(), `GET ${path} → ${response.status()}`);
  return response.json();
}

function stageLeads(board, stageId) {
  return [...new Map(board.leads.filter((lead) => lead.stageId === stageId)
    .map((lead) => [lead.id, lead])).values()];
}

function filteredFixture(leads) {
  for (const [index, lead] of leads.entries()) {
    const words = lead.contact.name.toLowerCase().match(/\p{L}{4,}/gu) ?? [];
    for (const word of words) {
      const matches = (item) => [item.contact.name, item.contact.accountName, item.contact.formName]
        .some((value) => value?.toLowerCase().includes(word));
      const laterMatch = leads.findIndex((item, i) => i > index + 1 && matches(item));
      if (laterMatch !== -1 && !matches(leads[index + 1])) {
        return { word, lead, next: leads[index + 1], target: leads[laterMatch], visible: leads.filter(matches) };
      }
    }
  }
}

async function drag(from, target, fraction) {
  await from.scrollIntoViewIfNeeded();
  await target.scrollIntoViewIfNeeded();
  const start = await from.boundingBox();
  const end = await target.boundingBox();
  assert.ok(start && end, "origem e destino visíveis");
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  try {
    await page.mouse.move(end.x + end.width / 2, end.y + end.height * fraction, { steps: 18 });
  } finally {
    await page.mouse.up();
  }
}

async function reloadPipeline(funnelId) {
  await page.goto(url("/pipeline"), { waitUntil: "commit" });
  const funnel = page.getByRole("combobox", { name: "Funil de vendas" });
  await funnel.selectOption(funnelId);
}

async function verifyCardOrder(column, leads) {
  const buttons = column.getByRole("button", { name: /^Abrir negociação de / });
  const first = column.getByRole("button", {
    name: `Abrir negociação de ${leads[0].contact.name}`,
    exact: true,
  });
  await buttons.first().and(first).waitFor({ timeout: 5000 });
  assert.deepEqual(
    await buttons.allTextContents(),
    leads.map((lead) => lead.contact.name)
  );
}

let restore;
try {
  assert.ok(email && password, "Informe E2E_EMAIL e E2E_PASSWORD da base de testes.");
  const login = await page.request.post(url("/api/auth/sign-in/email"), {
    headers: origin,
    data: { email, password },
  });
  assert.equal(login.status(), 200, "login");

  const board = await get("/api/pipeline/board");
  const stage = board.stages.find((candidate) => candidate.kind === "open" &&
    stageLeads(board, candidate.id).length >= 3 &&
    board.stages.some((other) => other.funnelId === candidate.funnelId && other.kind === "lost"));
  assert.ok(stage, "etapa aberta com pelo menos três negociações e etapa perdida no mesmo funil");
  const lost = board.stages.find((candidate) => candidate.kind === "lost" && candidate.funnelId === stage.funnelId);
  const empty = board.stages.find((candidate) => candidate.kind === "open" && candidate.funnelId === stage.funnelId &&
    candidate.id !== stage.id && stageLeads(board, candidate.id).length === 0);
  const original = stageLeads(board, stage.id);
  const [lead, next, target] = original;
  const endpoint = `/api/pipeline/stages/${stage.id}/reorder`;
  const activity = `/api/pipeline/leads/${lead.id}/activity`;
  const updateLead = `/api/pipeline/leads/${lead.id}`;
  const history = await get(activity);
  const column = page.getByRole("region", { name: stage.name, exact: true });
  const leadButton = (item) => page.getByRole("button", { name: `Abrir negociação de ${item.contact.name}`, exact: true });
  const card = (item) => leadButton(item).locator("xpath=ancestor::article");
  const start = async (item = lead) => {
    const handle = page.getByRole("button", { name: `Mover negociação de ${item.contact.name}`, exact: true });
    return await handle.count() ? handle : leadButton(item);
  };
  const observeWrite = () => page.waitForResponse((response) => response.url() === url(endpoint) &&
    response.request().method() === "POST", { timeout: 5000 });

  const filtered = filteredFixture(original);
  async function restoreBefore(item, neighbor) {
    const order = stageLeads(await get("/api/pipeline/board"), stage.id);
    const index = order.findIndex((current) => current.id === item.id);
    if (index !== -1 && order[index + 1]?.id === neighbor.id) return;
    const response = await page.request.post(url(endpoint), {
      headers: origin,
      maxRetries: 2,
      data: { leadId: item.id, targetId: neighbor.id, placement: "before" },
    });
    assert.ok(response.ok(), `restauração da ordem → ${response.status()}`);
  }

  let restoreFiltered;
  restore = async () => {
    await restoreFiltered?.();
    await restoreBefore(lead, next);
  };

  await reloadPipeline(stage.funnelId);
  await verifyCardOrder(column, original);
  const moving = observeWrite();
  await drag(await start(), card(target), 0.8);
  const moved = await moving;
  assert.ok(moved.ok(), `reordenação → ${moved.status()}`);
  assert.deepEqual(moved.request().postDataJSON(), { leadId: lead.id, targetId: target.id, placement: "after" });
  const reordered = [next, target, lead, ...original.slice(3)];
  await reloadPipeline(stage.funnelId);
  await verifyCardOrder(column, reordered);
  assert.deepEqual(await get(activity), history, "não registra mudança de etapa");

  const returning = observeWrite();
  await drag(await start(), card(next), 0.2);
  const returned = await returning;
  assert.ok(returned.ok(), `reordenação de volta → ${returned.status()}`);
  assert.deepEqual(returned.request().postDataJSON(), { leadId: lead.id, targetId: next.id, placement: "before" });
  await reloadPipeline(stage.funnelId);
  await verifyCardOrder(column, original);

  await (await start()).focus();
  await page.keyboard.press("Space");
  await page.locator('[data-overlay="true"]').waitFor({ timeout: 5000 });
  // O sensor de teclado do dnd-kit registra as próximas teclas após iniciar o arraste.
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.keyboard.press("ArrowDown");
  await page.locator(`[data-lead-id="${next.id}"][data-drop-side="after"]`).waitFor({ timeout: 5000 });
  const keyboardMove = observeWrite();
  await page.keyboard.press("Space");
  const keyboardSaved = await keyboardMove;
  assert.ok(keyboardSaved.ok(), "reordenação por teclado");
  assert.deepEqual(keyboardSaved.request().postDataJSON(), { leadId: lead.id, targetId: next.id, placement: "after" });
  await reloadPipeline(stage.funnelId);
  await verifyCardOrder(column, [next, lead, ...original.slice(2)]);
  await restoreBefore(lead, next);
  await reloadPipeline(stage.funnelId);
  await verifyCardOrder(column, original);

  const reject = async (route) => {
    await route.fulfill({ status: 503, json: { error: { message: "Falha simulada ao salvar a ordem" } } });
  };
  await page.route(url(endpoint), reject);
  const failing = observeWrite();
  await drag(await start(), card(target), 0.8);
  assert.equal((await failing).status(), 503);
  await page.getByRole("alert").filter({ hasText: "Não foi possível salvar a ordem." }).waitFor({ timeout: 5000 });
  await verifyCardOrder(column, original);
  await page.unroute(url(endpoint), reject);

  if (filtered) {
    const search = page.getByRole("textbox", { name: "Buscar por nome, telefone ou campanha" });
    const { word, lead: filteredLead, next: filteredNext, target: filteredTarget, visible } = filtered;
    await search.fill(word);
    await leadButton(filteredNext).waitFor({ state: "hidden" });
    await verifyCardOrder(column, visible);
    restoreFiltered = () => restoreBefore(filteredLead, filteredNext);
    const movingFiltered = observeWrite();
    await drag(await start(filteredLead), card(filteredTarget), 0.8);
    assert.ok((await movingFiltered).ok(), "reordenação com filtro");
    const withoutMoved = original.filter((item) => item.id !== filteredLead.id);
    const targetIndex = withoutMoved.findIndex((item) => item.id === filteredTarget.id);
    const filteredOrder = [...withoutMoved.slice(0, targetIndex + 1), filteredLead, ...withoutMoved.slice(targetIndex + 1)];
    await reloadPipeline(stage.funnelId);
    await verifyCardOrder(column, filteredOrder);
    await restoreFiltered();
    restoreFiltered = undefined;
    await reloadPipeline(stage.funnelId);
    await verifyCardOrder(column, original);
    console.log("Busca validada: a ordem dos cards ocultos foi preservada.");
  }

  const otherLead = board.leads.find((item) => item.stageId !== stage.id);
  if (otherLead) {
    const rejected = await page.request.post(url(endpoint), {
      headers: origin,
      data: { leadId: lead.id, targetId: otherLead.id, placement: "before" },
    });
    assert.equal(rejected.status(), 404, "destino de outra etapa não pode reordenar esta coluna");
    const stillOriginal = stageLeads(await get("/api/pipeline/board"), stage.id);
    assert.deepEqual(stillOriginal.map((item) => item.id), original.map((item) => item.id));
    console.log("API validada: um destino de outra etapa foi rejeitado.");
  }

  if (empty) {
    const accept = (route) => route.fulfill({ json: { simulated: true } });
    await page.route(url(updateLead), accept);
    const movingStage = page.waitForResponse((response) => response.url() === url(updateLead) &&
      response.request().method() === "PATCH", { timeout: 5000 });
    await drag(await start(), page.getByRole("region", { name: empty.name, exact: true }), 0.19);
    const simulated = await movingStage;
    assert.equal((await simulated.json()).simulated, true, "movimento entre etapas interceptado pela simulação");
    assert.equal(simulated.request().postDataJSON().stageId, empty.id);
    await page.unroute(url(updateLead), accept);
    await reloadPipeline(stage.funnelId);
    await verifyCardOrder(column, original);
    console.log("Arraste entre etapas validado com uma gravação simulada.");
  }

  await drag(await start(), page.getByRole("region", { name: lost.name, exact: true }), 0.19);
  const lossDialog = page.getByRole("dialog", { name: "Motivo da perda" });
  await lossDialog.getByRole("button", { name: "Cancelar", exact: true }).click({ timeout: 5000 });
  await reloadPipeline(stage.funnelId);
  await verifyCardOrder(column, original);
  assert.deepEqual(await get(activity), history);
  assert.deepEqual(errors, [], "erros de JavaScript no navegador");
  console.log("Pipeline validado: reordenação por mouse e teclado, persistência, restauração após falha e cancelamento da perda.");
} finally {
  try {
    await restore?.();
  } finally {
    await browser.close();
  }
}
