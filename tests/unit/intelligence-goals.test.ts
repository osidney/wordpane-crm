import { expect, test, vi } from "vitest";
import {
  divide,
  goalCommand,
  progress,
  type Goal,
} from "@/lib/intelligence-goals";
import { goalFindings } from "@/server/management/progress";
import { permitted } from "@/server/management/engine";
import { defaults } from "@/server/management/store";
const { pg } = vi.hoisted(() => ({ pg: vi.fn() }));
vi.mock("@/lib/db", () => ({ schema: {}, getSql: () => pg }));
vi.mock("@/server/ai/team-store", () => ({ published: vi.fn() }));
vi.mock("@/server/analytics/period", () => ({
  businessTimezone: async () => "UTC",
}));
const goal: Goal = {
  metric: "wins",
  currency: "BRL",
  id: "id",
  starts: "2026-03-01",
  ends: "2026-03-10",
  guidance: false,
  allocations: [
    { agent: "a", quota: 6, name: "Ana" },
    { agent: "b", quota: 4, name: "Bia" },
  ],
};
test("divide sem perder unidades ou centavos e exige soma exata, cotas positivas e agentes distintos", () => {
  expect(divide(10001, 3)).toEqual([3334, 3334, 3333]);
  const data = { ...goal, kind: "create", target: 10 };
  expect(goalCommand.parse(data)).toMatchObject({
    target: 10,
    guidance: false,
  });
  for (const bad of [
    { target: 11 },
    { starts: "2026-03-11" },
    { ends: "2027-03-02" },
    { starts: "2026-02-30" },
    {
      allocations: [
        { agent: "a", quota: 10 },
        { agent: "b", quota: 0 },
      ],
    },
    {
      allocations: [
        { agent: "a", quota: 4 },
        { agent: "a", quota: 6 },
      ],
    },
  ]) {
    expect(goalCommand.safeParse({ ...data, ...bad }).success).toBe(false);
  }
});
test("mede o ritmo por dias completos, sem redistribuir vendas de terceiros nem gerar alerta fora do período", () => {
  const totals = new Map([
    ["a", 3],
    ["b", 1],
    ["other", 99],
  ]);
  const result = progress(goal, "2026-03-06", totals);
  expect(result).toMatchObject({
    actual: 4,
    target: 10,
    shares: [
      { actual: 3, behind: false },
      { actual: 1, behind: true },
    ],
  });
  for (const day of ["2026-02-28", "2026-03-01", "2026-03-11"])
    expect(progress(goal, day, totals).shares.some((a) => a.behind)).toBe(
      false,
    );
});
test("uma recomendação por cota em atraso exige autorização de tarefa e distingue aprovação de execução automática", async () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date("2026-03-06T12:00:00Z"));
    pg.mockImplementation((parts: TemplateStringsArray) => {
      const sql = parts.join(" ");
      if (sql.includes("select id,metric")) return [goal];
      if (sql.includes("with closing"))
        return [{ goal: goal.id, agent: "a", total: "3" }];
      return [];
    });
    const findings = await goalFindings("org");
    expect(findings).toMatchObject([
      { manager: "goals", source: "id", target: "b", action: "task" },
    ]);
    const f = findings[0]!,
      p = defaults("goals");
    expect(permitted(p, f, false)).toBe(false);
    expect(permitted({ ...p, enabled: true, level: 4 }, f, true)).toBe(false);
    p.enabled = true;
    p.allowed = ["task"];
    p.level = 2;
    expect(permitted(p, f, false)).toBe(true);
    expect(permitted(p, f, true)).toBe(false);
    expect(permitted({ ...p, level: 3 }, f, true)).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});
