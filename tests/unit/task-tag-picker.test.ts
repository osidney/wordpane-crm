import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import {
  TaskTagPicker,
  taskTagCatalog,
  taskTagOptions,
} from "@/components/tasks/task-tag-picker";

const bug = { name: "Bug", color: "#952445" };
const review = { name: "Revisão final", color: "#008750" };
const tasks = [
  {
    status: "open",
    tags: [{ name: "  BUG  ", color: "#112233" }],
    updatedAt: "2026-01-01T00:00:00Z",
  },
  {
    status: "done",
    tags: [bug, review],
    updatedAt: "2026-02-01T00:00:00Z",
  },
];

test("reaproveita a grafia e a cor mais recentes, inclusive de tarefas concluídas", () => {
  const catalog = taskTagCatalog(tasks);
  expect([...catalog.values()]).toEqual([bug, review]);
  expect(taskTagOptions(catalog, [], "   bug ", "#000000").candidate).toEqual(bug);
  expect(taskTagOptions(catalog, [], "revisa", "#000000").suggestions).toEqual([review]);
  expect(tasks[0]?.status).toBe("open");
});

test("limita as sugestões às tarefas recebidas em cada consulta", () => {
  expect(taskTagCatalog(tasks).size).toBe(2);
  expect(taskTagCatalog(tasks.slice(0, 1)).size).toBe(1);
  expect(taskTagCatalog([]).size).toBe(0);
});

test("omite as já aplicadas e bloqueia duplicação por digitação", () => {
  const state = taskTagOptions(taskTagCatalog(tasks), [review], "REVISÃO   FINAL ", "#123456");
  expect(state.duplicate).toBe(true);
  expect(state.candidate).toBeNull();
  expect(state.suggestions).toEqual([]);
  expect(taskTagOptions(taskTagCatalog(tasks), [review], "", "#123456").suggestions).toEqual([bug]);
});

test("aceita nova etiqueta com cor personalizada, sem permitir nome vazio ou mais de vinte por tarefa", () => {
  const catalog = taskTagCatalog(tasks);
  const color = "#abc123";
  expect(taskTagOptions(catalog, [], "  Suporte ", color).candidate).toEqual({ name: "Suporte", color });
  expect(taskTagOptions(catalog, [], " ", color).candidate).toBeNull();
  const full = Array.from({ length: 20 }, (_, i) => ({ name: "Tag " + i, color }));
  expect(taskTagOptions(catalog, full, "Bug", color)).toMatchObject({
    candidate: null,
    full: true,
    suggestions: [],
  });
});

test("separa a ação de usar das selecionadas e mantém os controles acessíveis sem submeter a tarefa", () => {
  const html = renderToStaticMarkup(createElement(TaskTagPicker, {
    tasks, tags: [review], failed: false, loading: false, onChange: () => undefined,
  }));
  expect(html).toContain('aria-label="Usar etiqueta Bug"');
  expect(html).toContain('--task-tag-color:#952445');
  expect(html).toContain('aria-label="Remover etiqueta Revisão final"');
  expect(html).not.toContain('aria-label="Usar etiqueta Revisão final"');
  expect(html).not.toContain('type="submit"');
});
