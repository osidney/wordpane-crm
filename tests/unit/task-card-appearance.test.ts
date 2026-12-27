import { expect, test } from "vitest";
import {
  defaultAppearance,
  taskCardColor,
  taskListColor,
  type TaskCardAppearance,
} from "@/lib/task-card-appearance";
import { emptyPrefs, prefs } from "@/lib/task-workspace";

const listId = "00342383-586c-43e3-8bea-2d1ce67b0001";
const anotherList = "00342383-586c-43e3-8bea-2d1ce67b0002";
const stripe: TaskCardAppearance = { style: "stripe", source: "priority" };
const tint: TaskCardAppearance = { style: "tint", source: "list", listColors: { [listId]: "#13AA8d" } };

test("preferências antigas mantêm o modelo padrão e o novo modelo preserva os quadros", () => {
  const previous = {
    ...emptyPrefs,
    folders: { [listId]: "Equipe" },
    boards: { [listId]: { mode: "kanban", sections: [], positions: {} } },
  };
  expect(prefs.parse(previous)).toEqual(previous);
  expect(defaultAppearance).toEqual({ style: "default", source: "priority" });
  const updated = { ...previous, appearance: tint };
  expect(prefs.parse(JSON.parse(JSON.stringify(updated)))).toEqual(updated);
});

test.each([
  { ...tint, style: "border" },
  { ...tint, source: "member" },
  { ...tint, listColors: { all: "#abcdef" } },
  { ...tint, listColors: { [listId]: "#123" } },
  { ...tint, listColors: { [listId]: "var(--brand)" } },
])("rejeita preferências de destaque inválidas %o", (appearance) => {
  expect(prefs.safeParse({ ...emptyPrefs, appearance }).success).toBe(false);
});

test("o padrão preserva a aparência original e as prioridades só destacam níveis definidos", () => {
  expect(taskCardColor({ priority: 3 }, defaultAppearance)).toBeUndefined();
  expect(taskCardColor({}, stripe)).toBeUndefined();
  expect([0, 1, 2, 3].map((priority) => taskCardColor({ priority }, stripe))).toEqual([
    undefined, "#4484e5", "#e6951c", "#e34f51",
  ]);
});

test("a primeira etiqueta válida prevalece, sem usar a prioridade como alternativa", () => {
  const choice = { ...stripe, source: "tag" } as const;
  const tags = [{ color: "red" }, { color: "#00aBCd" }, { color: "#ABCDEF" }];
  expect(taskCardColor({ tags, priority: 3 }, choice)).toBe("#00aBCd");
  expect(taskCardColor({ tags: [], priority: 3 }, choice)).toBeUndefined();
});

test("cores de listas são pessoais e continuam estáveis entre modelos", () => {
  const auto = { ...stripe, source: "list" } as const;
  const task = { listId, priority: 3 };
  const color = taskListColor(listId, auto);
  expect(color).toMatch(/^#[a-f0-9]{6}$/i);
  expect(taskCardColor(task, tint)).toBe("#13AA8d");
  expect(taskCardColor(task, auto)).toBe(color);
  expect(taskCardColor({ listId: anotherList }, tint)).toBe(taskListColor(anotherList, auto));
  expect(taskCardColor({ listId: null, priority: 3 }, tint)).toBeUndefined();
  expect(taskCardColor(task, { ...tint, style: "default" })).toBeUndefined();
});
