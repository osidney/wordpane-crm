import { expect, test } from "vitest";
import { quickParse, prefs, emptyPrefs } from "@/lib/task-workspace";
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
