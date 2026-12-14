import { expect, it } from "vitest";
import { assess } from "@/lib/agent-opportunities";
const calm = {
  overdue: false,
  unread: false,
  high: false,
  idle: false,
  missing: false,
};
it("não pontua sem sinais", () =>
  expect(assess(calm)).toMatchObject({ score: 0, reasons: [] }));
it("explica a soma e prioriza o compromisso vencido", () => {
  const r = assess({
    ...calm,
    overdue: true,
    high: true,
    unread: true,
    idle: true,
  });
  expect(r.score).toBe(95);
  expect(r.reasons).toHaveLength(4);
  expect(r.suggestion).toContain("vencido");
});
it("propõe definir a próxima ação sem prazo", () =>
  expect(assess({ ...calm, missing: true })).toMatchObject({
    score: 5,
    suggestion: expect.stringContaining("data"),
  }));
