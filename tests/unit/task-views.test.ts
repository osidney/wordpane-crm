import { describe, it, expect } from "vitest";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TaskViews } from "@/components/tasks/views";
import { defaultAppearance } from "@/lib/task-card-appearance";
import { defaults, emptyPrefs, taskBoard } from "@/lib/task-workspace";
import { arrange } from "@/components/tasks/organize";
import {
  activeColumn,
  conflicts,
  calendarDays,
  interval,
  moveDates,
  quadrant,
} from "@/components/tasks/views/planning";
import type { Task } from "@/components/tasks/model";
import type { Entry } from "@/components/tasks/timeline";
const tz = "America/Sao_Paulo";
it("seleciona a primeira coluna com resultado ou mantém a seleção explícita, inclusive Sem seção", () => {
  const columns = [{ id: "" }, { id: "a" }, { id: "b" }];
  const grouped = new Map([["b", [{} as Entry]]]);
  expect(activeColumn(columns, grouped)).toBe("b");
  expect(activeColumn(columns, grouped, "removida")).toBe("b");
  expect(activeColumn(columns, grouped, "")).toBe("");
  expect(activeColumn(columns, grouped, "a")).toBe("a");
  expect(activeColumn(columns, new Map())).toBe("");
  expect(activeColumn([], new Map())).toBeUndefined();
});
const task = {
  startAt: "2028-02-28T12:00:00Z",
  dueAt: "2028-03-01T19:00:00Z",
  priority: 3,
} as Task;

describe("Seções do Kanban", () => {
  const board = taskBoard(emptyPrefs, "");
  const [first, last] = [board.sections[0]!, board.sections[1]!] as const;
  const current = { ...task, title: "Entregar proposta", status: "open", id: "item" } as Task;
  const entry: Entry = {
    key: current.id, title: current.title, task: current, kind: "task",
    detail: "Colega", done: false, iso: current.dueAt, day: "2028-03-01", allDay: false,
  };
  const ignore = () => undefined;
  const component = (overrides: Partial<ComponentProps<typeof TaskViews>> = {}) =>
    renderToStaticMarkup(createElement(TaskViews, {
      view: "kanban", appearance: defaultAppearance, records: undefined,
      rows: [entry], all: [current], timezone: tz, today: "2028-02-22", names: new Map(),
      taskBoard: { ...board, positions: { item: last.id } },
      history: false, sectionFilter: "", filterKey: "buscar",
      open: ignore, onFileRemoved: ignore, manages: () => true,
      createInSection: ignore, toggle: ignore, patch: ignore, move: ignore, editSection: ignore,
      ...overrides,
    }));

  it("mantém os destinos, seleciona a seção com tarefa e oferece criação por coluna", () => {
    const html = component();
    expect(html).toContain("Sem seção (0)");
    expect(html).toContain("Em andamento (0)");
    expect(html).toContain("Em revisão (1)");
    expect(html).toContain("Concluído (0)");
    expect(html).toContain('aria-label="Criar tarefa em Em revisão"');
    expect(html).not.toContain('aria-label="Criar tarefa em Concluído"');
    expect(html).toMatch(/data-current="true"[^>]*><header><h3[^>]*>Em revisão</);
    expect(html.match(/<article/g)).toHaveLength(1);
    expect(html).toContain('draggable="true"');
  });

  it("escolhe a seção filtrada mesmo vazia, com retorno à busca e sem ações de escrita", () => {
    const html = component({
      rows: [], manages: () => false, createInSection: undefined, sectionFilter: last.id, clearFilters: ignore,
    });
    expect(html).toContain("Nenhum resultado");
    expect(html).toContain("Limpar filtros");
    expect(html).toMatch(/data-current="true"[^>]*><header><h3[^>]*>Em revisão</);
    expect(html).not.toContain("Criar tarefa em");
    const readonly = component({ manages: () => false, createInSection: undefined });
    expect(readonly).not.toContain("draggable=");
    expect(readonly).not.toContain("Concluir Entregar proposta");
  });

  it("histórico preserva o nome da seção de origem sem duplicar cartões", () => {
    const completed = { ...current, status: "done" as const };
    const html = component({ history: true, rows: [{ ...entry, done: true, task: completed }], all: [completed] });
    expect(html).toContain("Concluído (1)");
    expect(html).toContain("Seção do Kanban · Em revisão");
    expect(html).toContain("Reabrir Entregar proposta");
    expect(html).not.toContain("Arraste para concluir");
    expect(html.match(/<section/g)).toHaveLength(1);
    expect(html.match(/<article/g)).toHaveLength(1);
  });

  it("agrupar por seção segue a ordem das colunas e mantém a família da subtarefa encontrada", () => {
    const child = { ...entry, key: "filha", task: { ...current, id: "filha", parentId: "outra" } };
    const root = { key: "item", title: entry.title, root: entry, children: [], completed: 0, total: 0 };
    const context = { key: "outra", title: "Tarefa principal", children: [child], completed: 0, total: 1 };
    const groups = arrange(
      new Map([["2028-03-01", [root, context]]]),
      { ...defaults, group: "section" },
      { ...board, positions: { item: last.id, filha: first.id } },
    );
    expect([...groups.keys()]).toEqual([first.name, last.name]);
    expect(groups.get(first.name)).toEqual([context]);
    expect(groups.get(last.name)).toEqual([root]);
  });
});

describe("Planejamento de tarefas", () => {
  it("inclui ano bissexto e semanas completas", () => {
    const month = calendarDays("2028-02-22", "month");
    expect(month).toContain("2028-02-29");
    expect(month.length % 7).toBe(0);
    expect(calendarDays("2027-01-01", "week")).toHaveLength(7);
    expect(calendarDays("2026-12-31", "day")).toEqual(["2026-12-31"]);
  });
  it("move prazo preservando hora e extensão", () => {
    expect(moveDates(task, "2028-03-04", tz)).toEqual({
      startAt: "2028-03-02T12:00:00.000Z",
      dueAt: "2028-03-04T19:00:00.000Z",
    });
    expect(moveDates(task, "2028-03-05", tz, "start")).toBeNull();
    expect(moveDates(task, "2028-02-25", tz, "end")).toBeNull();
    expect(moveDates(task, "2028-02-29", tz, "start")?.dueAt).toBe(task.dueAt);
  });
  it("distingue importância e urgência sem inventar prazo", () => {
    expect(quadrant({ task, day: "2027-01-01" } as Entry, "2027-01-02")).toBe(
      0,
    );
    expect(quadrant({ task, day: "" } as Entry, "2027-01-02")).toBe(1);
    expect(quadrant({ day: "2027-01-02" } as Entry, "2027-01-02")).toBe(2);
    expect(quadrant({ day: "2028-01-02" } as Entry, "2027-01-02")).toBe(3);
    expect(interval({ task, day: "" } as Entry, tz)).toEqual({
      start: "2028-02-28",
      end: "2028-02-28",
    });
  });
  it("respeita trocas de fuso e recusa horário inexistente", () => {
    expect(
      moveDates(
        { ...task, startAt: null, dueAt: "2026-03-06T07:30:00Z" },
        "2026-03-08",
        "America/New_York",
      ),
    ).toBeNull();
  });
});

it("avisa sobreposição do corresponsável, excluindo intervalos adjacentes e concluídos", () => {
  const base = { ...task, id: "a", assigneeId: "1", coassigneeIds: ["2"] };
  expect(
    [
      ...conflicts([
        base,
        { ...task, id: "b", assigneeId: "2" },
        { ...task, id: "d", assigneeId: "2", status: "done" },
        {
          ...task,
          id: "e",
          assigneeId: "2",
          startAt: base.dueAt,
          dueAt: "2028-03-02T20:00:00Z",
        },
      ]),
    ].sort(),
  ).toEqual(["a", "b"]);
});
