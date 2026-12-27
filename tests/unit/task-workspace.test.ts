import { expect, test } from "vitest";
import {
  defaults,
  emptyPrefs,
  matchesSection,
  matchesTaskSearch,
  normalizeSearch,
  placeTasks,
  prefs,
  quickParse,
  taskBoard,
  taskSection,
  updateSections,
  type Preferences,
} from "@/lib/task-workspace";
const parse = (s: string) => quickParse(s, "2026-12-31", "America/Sao_Paulo");
test("captura rápida preserva título e extrai prazo, prioridade e lembrete", () => {
  expect(
    parse(
      "Ligar para o Rafael amanhã às 14h, prioridade alta, lembrar 30 minutos antes",
    ),
  ).toMatchObject({
    title: "Ligar para o Rafael",
    contact: "Rafael",
    priority: 3,
    day: "2027-01-01",
    clock: "14:00",
    reminder: 30,
  });
  expect(parse("Revisar depois de amanhã às 9h15")).toMatchObject({
    day: "2027-01-02",
    clock: "09:15",
  });
  expect(parse("Revisar")).toMatchObject({
    day: "",
    clock: "",
    priority: 0,
    reminder: null,
  });
  expect(() => parse("Revisar 31/02/2027")).toThrow();
});
test("preferências aceitam quadros independentes e rejeitam modos desconhecidos", () => {
  const board = { sections: [], positions: {}, mode: "kanban" };
  const data = {
    ...emptyPrefs,
    boards: { all: board, none: { ...board, mode: "matrix" } },
  };
  expect(prefs.parse(data)).toEqual(data);
  expect(
    prefs.safeParse({ ...data, boards: { all: { ...board, mode: "bad" } } })
      .success,
  ).toBe(false);
});

const listId = "00342383-586c-43e3-8bea-2d1ce67b0001";
const parentId = "00342383-586c-43e3-8bea-2d1ce67b0002";
const childId = "00342383-586c-43e3-8bea-2d1ce67b0003";
const initial = taskBoard(emptyPrefs, listId);
const working = initial.sections[0]!;
const review = initial.sections[1]!;
const board = { ...initial, positions: { [parentId]: working.id, [childId]: review.id } };
const saved: Preferences["saved"][number] = {
  id: crypto.randomUUID(), name: "Em revisão", listId, span: 7,
  scope: "mine", view: "all", query: "", origin: "",
  criteria: { ...defaults, section: review.id, group: "section" },
};
const settings: Preferences = {
  ...emptyPrefs, boards: { [listId]: board, all: board },
  saved: [saved, { ...saved, listId: "", id: crypto.randomUUID() }],
};

test("busca reconhece seção pessoal, acentos e subtarefas sem atribuir seções a compromissos", () => {
  const query = normalizeSearch("  REVISAO  ");
  expect(matchesTaskSearch(board, childId, query, ["Ligar"])).toBe(true);
  expect(matchesTaskSearch(board, parentId, query, ["Ligar"])).toBe(false);
  expect(matchesTaskSearch(board, parentId, query, ["Revisão da proposta"])).toBe(true);
  expect(matchesTaskSearch(board, undefined, "sem secao", ["Reunião"])).toBe(false);
  expect(matchesSection(board, parentId, review.id)).toBe(false);
  expect(matchesSection(board, childId, review.id)).toBe(true);
  expect(matchesSection(board, undefined, "none")).toBe(false);
  expect(matchesSection(board, undefined, "")).toBe(true);
  const other = taskBoard(settings, "none");
  expect(matchesSection(other, childId, "none")).toBe(true);
  expect(matchesTaskSearch(other, childId, "sem secao", [])).toBe(true);
});

test("criar e mover preserva outras tarefas e ignora listas ou destinos incompatíveis", () => {
  const pair = [{ id: childId, listId }, { id: parentId, listId: null }];
  expect(placeTasks(initial, pair, listId, review.id)).toEqual({ [childId]: review.id });
  expect(placeTasks(initial, pair, "none", review.id)).toEqual({ [parentId]: review.id });
  expect(placeTasks(initial, pair, "", review.id)).toEqual({ [childId]: review.id, [parentId]: review.id });
  const moved = placeTasks(board, pair, listId, working.id);
  expect(moved).toEqual({ [childId]: working.id, [parentId]: working.id });
  expect(placeTasks(board, pair, listId, "")).toEqual({ [parentId]: working.id });
  expect(placeTasks(board, pair, listId, "-done")).toBe(board.positions);
  expect(taskSection(board, childId)).toEqual(review);
});

test("renomear e reordenar conservam o filtro por id, remover limpa só o quadro selecionado", () => {
  const renamed = { ...review, name: "Aprovação" };
  const edited = updateSections(settings, listId, [renamed, working]);
  expect(edited.settings.saved).toEqual(settings.saved);
  expect(matchesTaskSearch(taskBoard(edited.settings, listId), childId, "aprovacao", [])).toBe(true);
  const removed = updateSections(edited.settings, listId, [working]);
  expect(removed.clearMissing(saved.criteria).section).toBe("");
  expect(removed.clearMissing({ ...defaults, section: "none" }).section).toBe("none");
  expect(removed.settings.saved.map((item) => item.criteria.section)).toEqual(["", review.id]);
  expect(taskSection(taskBoard(removed.settings, listId), childId).id).toBe("");
  expect(taskSection(taskBoard(removed.settings, ""), childId).id).toBe(review.id);
  expect(taskSection(taskBoard(removed.settings, listId), parentId)).toEqual(working);
  expect(prefs.parse(removed.settings)).toEqual(removed.settings);
});

test("filtros antigos continuam válidos e somente destinos reais ou Sem seção podem ser salvos", () => {
  const withSection = (section?: string) => prefs.parse({
    ...settings,
    saved: [{ ...saved, criteria: { ...defaults, section } }],
  }).saved[0]!.criteria.section;
  expect(withSection()).toBe("");
  expect(withSection("none")).toBe("none");
  expect(withSection(review.id)).toBe(review.id);
  expect(() => withSection("-done")).toThrow();
});
