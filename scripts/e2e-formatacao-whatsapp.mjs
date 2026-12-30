import assert from "node:assert/strict";
import { chromium, expect } from "playwright/test";

const base = "http://127.0.0.1:3220";
const browser = await chromium.launch({ executablePath: process.env.LOCAL_TEST_CHROME });
try {
  const width = Number(process.env.WHATSAPP_TEST_WIDTH || 390);
  const context = await browser.newContext({ viewport: { width, height: 900 } });
  const auth = await context.request.post(base + "/api/auth/sign-in/email", {
    headers: { origin: base },
    data: { email: process.env.LOCAL_ADMIN_EMAIL, password: process.env.LOCAL_ADMIN_PASSWORD },
  });
  assert.equal(auth.status(), 200);
  const { conversations } = await (await context.request.get(base + "/api/conversations")).json();
  const chat = conversations.find(item => item.channel === "whatsapp" && item.composer.uazapi && item.windowOpen && !item.archived);
  assert.ok(chat, "A validação exige uma conversa local de WhatsApp com Uazapi e a janela aberta.");

  const page = await context.newPage();
  const endpoint = base + "/api/conversations/" + encodeURIComponent(chat.id) + "/messages";
  let outbound;
  await page.route(endpoint, async route => {
    if (route.request().method() !== "POST") return route.continue();
    outbound = route;
  });

  await page.goto(base + "/inbox?conversation=" + encodeURIComponent(chat.id));
  const tools = page.getByRole("group", { name: "Ferramentas da resposta" });
  await expect(tools.getByRole("button", { name: "Mais ações" })).toBeVisible();
  await expect(tools.getByRole("button", { name: "Enviar botões ou carrossel" })).toBeVisible();
  await expect(tools.getByRole("button", { name: "Mais ferramentas de atendimento" })).toHaveCount(0);
  await tools.getByRole("button", { name: "Enviar botões ou carrossel" }).click();
  const interactive = page.getByRole("dialog", { name: "Mensagem interativa" });
  await expect(interactive).toBeVisible();
  await interactive.getByRole("button", { name: "Fechar", exact: true }).click();
  const composer = page.getByPlaceholder("Escreva uma resposta…");
  await composer.fill("Olá, plano demonstrativo!");
  await composer.evaluate(field => field.setSelectionRange(5, 24));
  await page.getByRole("button", { name: "Formatar mensagem", exact: true }).click();
  const toolbar = page.getByRole("group", { name: "Formatação do WhatsApp" });
  await toolbar.getByRole("button", { name: "Negrito", exact: true }).click();
  const raw = "Olá, *plano demonstrativo*!";
  await expect(composer).toHaveValue(raw);
  await expect.poll(() => composer.evaluate(field => [field.selectionStart, field.selectionEnd])).toEqual([6, 25]);
  if (process.env.WHATSAPP_FORMAT_SCREENSHOT) {
    await composer.locator("..").screenshot({ path: process.env.WHATSAPP_FORMAT_SCREENSHOT });
  }

  await page.getByRole("button", { name: "Enviar", exact: true }).click();
  await expect.poll(() => outbound?.request().postDataJSON().text).toBe(raw);
  await expect(page.locator('[data-message-id^="tmp_"] strong')).toHaveText("plano demonstrativo");
  await outbound.fulfill({
    status: 422,
    json: { error: { message: "Envio interceptado no teste local." } },
  });
  await expect(composer).toHaveValue(raw);
  await expect(page.getByText("Envio interceptado no teste local.")).toBeVisible();

  await tools.getByRole("button", { name: "Mais ações" }).click();
  await page.getByRole("menuitem", { name: "Agendar atendimento" }).click();
  const dialog = page.getByRole("dialog", { name: "Agenda da conversa" });
  const message = dialog.getByLabel("Mensagem", { exact: true });
  await message.fill("a".repeat(4096));
  await message.evaluate(field => field.setSelectionRange(0, 1));
  await dialog.getByRole("button", { name: "Negrito", exact: true }).click();
  await expect(dialog.getByText("A formatação excede o limite de caracteres.")).toBeVisible();
  await expect(message).toHaveValue("a".repeat(4096));

  await message.fill("Plano básico\nPlano completo");
  await message.evaluate(field => field.select());
  await dialog.getByRole("button", { name: "Lista com marcadores", exact: true }).click();
  await expect(message).toHaveValue("- Plano básico\n- Plano completo");
  await expect(dialog).toBeVisible();
  if (chat.composer.uazapi) {
    await dialog.getByText("Carrossel", { exact: true }).click();
    const card = dialog.getByRole("group", { name: "Cartão 1", exact: true });
    const cardMessage = card.getByLabel("Texto", { exact: true });
    await cardMessage.fill("Oferta de teste");
    await cardMessage.evaluate(field => field.select());
    await card.getByRole("button", { name: "Tachado", exact: true }).click();
    await expect(cardMessage).toHaveValue("~Oferta de teste~");
  }
  const { proposals } = await (await context.request.get(base + "/api/proposals")).json();
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());
  const proposal = proposals.find(item => item.status === "accepted" || item.validUntil >= today);
  assert.ok(proposal, "A validação exige uma proposta de demonstração com envio disponível.");
  const proposalEndpoint = base + "/api/proposals/" + proposal.id + "/delivery";
  let proposalPayload;
  await page.route(proposalEndpoint, async route => {
    if (route.request().method() !== "POST") return route.continue();
    proposalPayload = route.request().postDataJSON();
    await route.fulfill({ json: { proposalSentAt: new Date().toISOString() } });
  });

  await page.goto(base + "/propostas?id=" + proposal.id);
  await page.getByRole("button", { name: /Enviar pelo WhatsApp|Reenviar proposta/ }).click();
  const sendDialog = page.getByRole("dialog", { name: "Enviar proposta pelo WhatsApp" });
  const proposalMessage = sendDialog.getByLabel("Mensagem adicional (opcional)");
  await proposalMessage.fill("Olá, cliente!");
  await proposalMessage.evaluate(field => field.setSelectionRange(5, 12));
  await sendDialog.getByRole("button", { name: "Itálico", exact: true }).click();
  await expect(proposalMessage).toHaveValue("Olá, _cliente_!");
  await sendDialog.getByRole("button", { name: "Enviar proposta", exact: true }).click();
  await expect.poll(() => proposalPayload?.message).toBe("Olá, _cliente_!");
  await expect(page.getByText("Proposta enviada pelo WhatsApp.", { exact: true })).toBeVisible();

  console.log("OK: seleção, envio de texto puro interceptado, histórico, restauração em erro, agendamento e proposta.");
} finally {
  await browser.close();
}
