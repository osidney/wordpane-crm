import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { SubtaskCount } from "@/components/tasks/subtask-count";

const render = (completed: number, total: number, expanded?: boolean) =>
  renderToStaticMarkup(createElement(SubtaskCount, {
    completed,
    total,
    toggle: expanded === undefined ? undefined : {
      title: "Preparar proposta", expanded, onClick() {},
    },
  }));

test("não reserva espaço em tarefas sem subtarefas", () => {
  expect(render(0, 0)).toBe("");
});

test("mostra a fração e descreve o total, inclusive sem subtarefas visíveis para expandir", () => {
  const html = render(1, 1);
  expect(html).toContain('data-complete="true"');
  expect(html).toContain('aria-label="1 de 1 subtarefa concluída"');
  expect(html.replace(/<[^>]+>/g, "")).toBe("1/1");
  expect(html).not.toContain("<button");
  expect(html).not.toContain("<progress");
});

test.each([false, true])("mantém o comando de expansão separado da descrição do progresso (%s)", expanded => {
  const html = render(1, 3, expanded);
  expect(html).toContain('data-complete="false"');
  expect(html).toContain('aria-expanded="' + expanded + '"');
  expect(html).toContain('aria-label="' + (expanded ? "Recolher" : "Expandir") + ' subtarefas de Preparar proposta"');
  const id = html.match(/aria-describedby="([^"]+)"/)?.[1];
  expect(id).toBeTruthy();
  expect(html).toContain('id="' + id + '" hidden="">1 de 3 subtarefas concluídas');
  expect(html).toContain("1/3");
});
