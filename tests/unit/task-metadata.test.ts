import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { TaskMetadata, TaskPriority, TaskTag } from "@/components/tasks/task-metadata";

const tag = { name: "Desenvolvimento", color: "#18ab76" };

test("ordena pasta, etiquetas da tarefa e do CRM e responsável", () => {
  const html = renderToStaticMarkup(
    createElement(TaskMetadata, {
      listName: "Desenvolvimento CRM",
      tags: [tag, { name: "Bug", color: "#db2035" }],
      recordLabels: createElement("span", null, "Cliente ativo"),
      detail: "Marina",
    }),
  );
  expect(html.replace(/<[^>]+>/g, "")).toBe(
    "Desenvolvimento CRMDesenvolvimentoBugCliente ativoMarina",
  );
  expect(html).toContain("--task-tag-color:#18ab76");
  expect(html).toContain("--task-tag-color:#db2035");
  expect(html).not.toContain("<button");
});

test("omite campos vazios sem deixar espaços entre os dados da tarefa", () => {
  const html = renderToStaticMarkup(
    createElement(TaskMetadata, { tags: [], listName: null, detail: "Marina" }),
  );
  expect(html).toMatch(/<small[^>]*><span>Marina<\/span><\/small>/);
});

test("somente a etiqueta editável oferece o comando de remover", () => {
  const html = renderToStaticMarkup(
    createElement(TaskTag, { tag, onRemove: () => undefined }),
  );
  expect(html).toContain('aria-label="Remover etiqueta Desenvolvimento"');
  expect(html).toContain('type="button"');
});

test.each([[1, "Baixa"], [2, "Média"], [3, "Alta"]] as const)(
  "prioridade %i é exibida uma vez, com descrição acessível e sem bandeira",
  (level, label) => {
    const html = renderToStaticMarkup(createElement(TaskPriority, { level }));
    expect(html).toContain('data-priority="' + level + '"');
    expect(html).toContain('title="Prioridade ' + label.toLowerCase() + '"');
    expect(html.replace(/<[^>]+>/g, "")).toBe("Prioridade " + label);
    expect(html).not.toContain("<svg");
  },
);

test("tarefas sem prioridade não reservam espaço para um indicador", () => {
  expect(renderToStaticMarkup(createElement(TaskPriority, { level: 0 }))).toBe("");
  expect(renderToStaticMarkup(createElement(TaskPriority, { level: undefined }))).toBe("");
});
