import assert from "node:assert/strict";
import { chromium, expect } from "playwright/test";

const base = "http://127.0.0.1:3220";
const workspace = base + "/api/tasks/workspace";
const longList = "Lista de teste ".padEnd(80, "X");

async function checkFilters(page) {
  const tools = page.locator("#task-search-tools");
  const select = (name, value) => tools.getByLabel(name, { exact: true }).selectOption(value);
  const original = page.viewportSize();
  const measure = async () => {
    const layout = await tools.evaluate((bar) => {
      // Um aviso global pode deslocar a página inteira. Meça as duas barras no mesmo quadro.
      const tabs = document.querySelector('[role="group"][aria-label="Visualização"]');
      const actions = tabs.parentElement;
      const organize = [...actions.querySelectorAll("button")].find((b) => b.textContent.includes("Organizar"));
      const { y, height } = bar.getBoundingClientRect();
      const controls = [...bar.querySelectorAll("select")].map((field) => field.getBoundingClientRect());
      const [list, section, create] = ["Filtrar por lista", "Filtrar por seção", "Criar lista"]
        .map((name) => bar.querySelector(`[aria-label="${name}"]`).getBoundingClientRect());
      const lines = new Set([...bar.children].map((field) => field.getBoundingClientRect().y));
      return {
        ordered: list.right <= section.left && section.right <= create.left &&
          list.y === section.y && section.y === create.y && create.width > 0,
        actions: actions.clientHeight, counter: organize.clientWidth, height,
        controls: controls.slice(-4).map((r) => [r.x, r.y - y, r.width]),
        overflow: bar.scrollWidth > bar.clientWidth + 1,
        lines: lines.size,
        desktop: bar.clientWidth > 40 * parseFloat(getComputedStyle(document.documentElement).fontSize),
      };
    });
    assert.ok(layout.ordered, "Lista e seção devem preceder Criar lista na mesma linha");
    assert.ok(!layout.overflow);
    assert.equal(layout.lines, layout.desktop ? 1 : 3);
    return layout;
  };
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1440, 1280, 1090, 850, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const before = await measure();
    for (const [name, value] of [
      ["Planejamento de tarefas", "today"], ["Origem das tarefas", "task"],
      ["Planejamento de tarefas", "next-7"], ["Planejamento de tarefas", "next-30"],
      ["Planejamento de tarefas", "next-0"],
      ["Filtrar por seção", "none"], ["Responsabilidade", "team"],
      ["Responsabilidade", "mine"], ["Filtrar por seção", ""],
      ["Planejamento de tarefas", "done"], ["Planejamento de tarefas", "all"],
      ["Filtrar por lista", { label: longList }], ["Filtrar por lista", ""],
    ]) {
      await select(name, value);
      assert.deepEqual(await measure(), before, `${width}px · ${name} · ${JSON.stringify(value)}`);
    }
  }
  const create = tools.getByRole("button", { name: "Criar lista", exact: true });
  await tools.getByLabel("Filtrar por seção", { exact: true }).press("Tab");
  await expect(create).toBeFocused();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Criar lista" });
  await dialog.getByLabel("Nome da nova lista").fill("Lista descartada");
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(dialog).toBeHidden();
  await expect(create).toBeFocused();
  await page.setViewportSize(original);
}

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
  await page.route(base + "/api/tasks/lists", (r) => {
    assert.equal(r.request().method(), "GET", "Cancelar não deve gravar uma lista");
    return r.fulfill({ json: { lists: [
      { id: list, name: "Comercial" },
      { id: "2ab12ccd-6893-45e6-a591-115c8c5cffaa", name: longList },
    ] } });
  });
  await page.route(base + "/api/labels/records?*", (r) => r.fulfill({ json: {
    links: tasks.slice(0, 2).map((task) => ({ id: task.id, label: "test" })),
    labels: [{ id: "test", name: "Central", color: 0, hex: "#bc3173" }],
  } }));
  const warning = page.locator("body:not(:has(dialog[open]))").getByRole("button", { name: "Fechar aviso" }).first();
  await page.addLocatorHandler(warning, () => warning.click());
  await page.goto(base + "/tarefas");
  await view("Lista");
  await checkFilters(page);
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
  const title = button(tasks[0].title);
  await title.hover();
  await expect(title).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await checkFilters(page);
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
