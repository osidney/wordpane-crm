import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium, expect } from "playwright/test";

const base = "http://127.0.0.1:3220";
const browser = await chromium.launch({ executablePath: process.env.LOCAL_TEST_CHROME });
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const auth = await context.request.post(base + "/api/auth/sign-in/email", {
    headers: { origin: base },
    data: { email: process.env.LOCAL_ADMIN_EMAIL, password: process.env.LOCAL_ADMIN_PASSWORD },
  });
  assert.equal(auth.status(), 200);
  const page = await context.newPage();
  await page.goto(base + "/tarefas");
  await page.getByRole("button", { name: "Nova tarefa", exact: true }).click();
  const title = "Editor de tarefa · " + randomUUID();
  await page.getByLabel("Título da tarefa").fill(title);
  const description = page.getByRole("textbox", { name: "Descrição", exact: true });
  const format = page.getByRole("group", { name: "Formatação de descrição" });

  await description.click();
  await format.getByRole("button", { name: "Negrito" }).click();
  await page.keyboard.insertText("Plano comercial");
  await format.getByRole("button", { name: "Negrito" }).click();
  await page.keyboard.press("Enter");
  await format.getByRole("button", { name: "Lista com marcadores" }).click();
  await format.getByRole("button", { name: "Sublinhado" }).click();
  await page.keyboard.insertText("Revisar valores");
  await expect(description.locator("strong")).toHaveText("Plano comercial");
  await expect(description.locator("ul li u")).toHaveText("Revisar valores");
  if (process.env.TASK_EDITOR_SCREENSHOT) {
    await page.getByRole("dialog", { name: "Nova tarefa" }).screenshot({ path: process.env.TASK_EDITOR_SCREENSHOT });
  }
  const [created] = await Promise.all([
    page.waitForResponse(r => r.url() === base + "/api/tasks" && r.request().method() === "POST"),
    page.getByRole("button", { name: "Criar tarefa", exact: true }).click(),
  ]);
  assert.equal(created.status(), 201, await created.text());
  const { task } = await created.json();
  assert.match(task.description, /Plano comercial\s+Revisar valores/);
  await page.goto(base + "/tarefas/" + task.id);
  await expect(page.locator("strong").filter({ hasText: "Plano comercial" })).toBeVisible();
  await page.getByRole("button", { name: "Editar tarefa", exact: true }).click();
  await expect(description.locator("ul li u")).toHaveText("Revisar valores");
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();

  const editor = page.getByRole("textbox", { name: "Comentário da tarefa" });
  const comment = "Revisão disponível";
  await editor.click();
  await page.getByRole("group", { name: "Formatação de comentário da tarefa" })
    .getByRole("button", { name: "Itálico" }).click();
  await page.keyboard.insertText(comment);
  await expect(editor.locator("em")).toHaveText(comment);
  await page.getByRole("button", { name: "Adicionar comentário", exact: true }).click();
  await expect(page.getByRole("region", { name: "Histórico de comentários" }).locator("em")).toHaveText(comment);

  const path = base + "/api/tasks/" + task.id;
  const safe = await context.request.post(path + "/comments", {
    headers: { origin: base },
    data: {
      body: "Este comentário preserva a formatação",
      bodyHtml: '<p><u>Este comentário preserva a formatação</u><img src="https://example.test/fixture.png"><a href="ftp://example.test/">exemplo</a></p>',
    },
  });
  assert.equal(safe.status(), 201, await safe.text());
  const { comment: safeComment } = await safe.json();
  assert.equal(safeComment.bodyHtml, "<p><u>Este comentário preserva a formatação</u>exemplo</p>");
  await page.reload();
  await expect(page.locator("em").filter({ hasText: comment })).toBeVisible();

  const detail = await (await context.request.get(path)).json();
  const patched = await context.request.patch(path, {
    headers: { origin: base },
    data: { description: "Descrição atualizada em texto puro", revision: detail.task.revision },
  });
  assert.equal(patched.status(), 200, await patched.text());
  assert.equal((await patched.json()).task.descriptionHtml, null);
  await page.reload();
  await expect(page.getByText("Descrição atualizada em texto puro", { exact: true })).toBeVisible();
  console.log("OK: criação, descrição formatada, comentário, saneamento e atualizações em texto puro.");
} finally {
  await browser.close();
}
