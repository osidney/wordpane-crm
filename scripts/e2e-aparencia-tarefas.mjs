import assert from "node:assert/strict";
import { chromium, expect } from "playwright/test";

const base = "http://127.0.0.1:3220";
const workspace = base + "/api/tasks/workspace";

export async function checkAppearance(page) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const open = () => button("Organizar").click();
  const close = () => button("Ver tarefas").click();
  const model = (name) => page.getByRole("radio", { name, exact: true }).check();
  const source = page.getByRole("combobox", { name:"Cor por", exact: true });
  const views = page.getByRole("group", { name: "Visualização", exact: true });
  const view = (name) => views.getByRole("button", { name, exact: true }).click();
  const list = "6d0279f6-9241-484f-b22a-44abae40c153";
  const tasks = [3, 2, 1, 0].map((priority, i) => ({
    id: "017d62ae-73f4-4d02-90cc-43425435d2e" + i,
    title: "Exemplo de tarefa " + i, priority, status: "open", dueAt: null,
    listId: i === 3 ? null : list, listName: i === 3 ? null : "Comercial",
    tags: i ? [] : [{ name: "Retorno", color: "#7045b7" }, { name: "VIP", color: "#096213" }],
  }));
  await page.route(workspace, (r) => r.fulfill({ json: { revision: r.request().postDataJSON().revision + 1 } }));
  await page.route(base + "/api/tasks?*", async (r) => {
    const { items } = await (await r.fetch()).json();
    const seed = items.find((t) => t.status === "open" && !t.parentId);
    assert.ok(seed, "O usuário de demonstração precisa ter uma tarefa aberta.");
    await r.fulfill({ json: { items: tasks.map((task) => ({ ...seed, ...task })) } });
  });
  await page.route(base + "/api/tasks/lists", (r) => r.fulfill({ json: { lists: [{ id: list, name: "Comercial" }] } }));
  await page.route(base + "/api/labels/records?*", (r) => r.fulfill({ json: {
    links: tasks.slice(0, 2).map((task) => ({ id: task.id, label: "test" })),
    labels: [{ id: "test", name: "Central", color: 0, hex: "#bc3173" }],
  } }));
  const warning = page.locator("body:not(:has(dialog[open]))").getByRole("button", { name: "Fechar aviso" }).first();
  await page.addLocatorHandler(warning, () => warning.click());
  await page.goto(base + "/tarefas");
  await view("Lista");
  const colors = () => page.locator('[style*="--task-highlight:"]').evaluateAll((nodes) =>
    nodes.map((node) => node.style.getPropertyValue("--task-highlight").trim()).sort());
  await open();
  await model("Padrão");
  await expect(source).toHaveCount(0);
  await model("Faixa lateral");
  await source.selectOption("priority");
  await close();
  await expect.poll(colors).toEqual(["#4484e5", "#e34f51", "#e6951c"]);
  await open();
  await model("Fundo suave");
  await source.selectOption("tag");
  await close();
  await expect.poll(colors).toEqual(["#7045b7", "#bc3173"]);
  await view("Kanban");
  await expect(page.locator('article[style*="--task-highlight:"]')).toHaveCount(2);
  await expect.poll(colors).toEqual(["#7045b7", "#bc3173"]);
  await open();
  await source.selectOption("list");
  const picker = page.getByLabel("Cor da lista Comercial");
  const original = await picker.inputValue();
  await picker.fill("#d84e25");
  await close();
  await expect.poll(colors).toEqual(Array(3).fill("#d84e25"));
  await open();
  await button("Automática").click();
  await expect(picker).toHaveValue(original);
  await close();
  await expect.poll(colors).toEqual(Array(3).fill(original));
  await view("Matriz");
  await expect.poll(colors).toEqual([]);
  await view("Lista");
  await expect.poll(colors).toEqual(Array(3).fill(original));
  await open();
  await model("Padrão");
  await close();
  await expect.poll(colors).toEqual([]);
}

if (import.meta.main) {
  const browser = await chromium.launch({ executablePath: process.env.LOCAL_TEST_CHROME });
  const context = await browser.newContext({ serviceWorkers: "block" });
  try {
    const response = await context.request.post(base + "/api/auth/sign-in/email", {
      headers: { origin: base },
      data: { email: process.env.LOCAL_ADMIN_EMAIL, password: process.env.LOCAL_ADMIN_PASSWORD },
    });
    assert.equal(response.status(), 200);
    await checkAppearance(await context.newPage());
  } finally {
    await context.request.post(base + "/api/auth/sign-out", { headers: { origin: base }, data: {} });
    await browser.close();
  }
}
