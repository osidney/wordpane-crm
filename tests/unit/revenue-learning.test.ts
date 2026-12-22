import { describe, expect, it } from "vitest";
import {
  summarize,
  hypothesis,
  conversion,
  economics,
  type Observation,
} from "@/lib/revenue-learning";
import { learningIssue } from "@/lib/agent-learning";
import { reviewLearning } from "@/server/ai/team-learning";
import type { Agent } from "@/lib/agent-team";

const paid: Observation = {
  channel: "whatsapp",
  hour: 12,
  agent: "a",
  strategy: "offer",
  won: false,
  paid: 100,
  prior: false,
};
describe("Receita e aprendizado", () => {
  it("separa vitória de recebimento e isola períodos e agentes homônimos", () => {
    const report = summarize(
      [
        paid,
        { ...paid, agent: "b", won: true, paid: 0 },
        { ...paid, prior: true },
        { ...paid, agent: null, paid: 50 },
      ],
      [
        { id: "a", name: "Alex" },
        { id: "b", name: "Alex" },
      ],
    );
    expect(report.current).toEqual({
      leads: 3,
      won: 1,
      paid: 150,
      payers: 2,
      assisted: 2,
      assistedPaid: 100,
    });
    expect(conversion(report.previous)).toBe(100);
    expect(
      report.groups.find((g) => g.dimension === "agent")?.items,
    ).toHaveLength(3);
    expect(
      report.groups.find((g) => g.dimension === "hour")?.items[0]?.label,
    ).toBe("12h–17h");
    expect(
      economics(report.current, 20, { cost: 10, pending: 0, events: 2 }),
    ).toEqual({ balance: 120, margin: 80, aiReturn: 10 });
  });
  it("não presume preço zero ou divisão por zero", () => {
    const { current, previous } = summarize([paid], []);
    expect(conversion(previous)).toBeNull();
    expect(
      economics(current, 0, { cost: 0, pending: 0, events: 0 }).balance,
    ).toBeNull();
    expect(
      economics(current, 0, { cost: 5, pending: 1, events: 2 }).aiReturn,
    ).toBeNull();
    expect(
      economics(current, 0, { cost: 0, pending: 0, events: 1 }).aiReturn,
    ).toBeNull();
  });
  it("propõe teste só com base e instrução válida", () => {
    for (const count of [1, 5]) {
      for (const group of summarize(Array(count).fill(paid), []).groups) {
        const h = hypothesis(group.dimension, group.items[0]!);
        if (count < 5) expect(h).toBeNull();
        else {
          expect(h?.reason).toContain("manter 5");
          expect(learningIssue(h!.correction)).toBeFalsy();
        }
      }
    }
  });
  it("impede aprovação comercial sem comparação", async () => {
    expect(
      await reviewLearning(
        "org",
        "revenue:abc",
        "Admin",
        "approved",
        "Motivo",
        "Consulte a tabela vigente.",
        1,
        "u",
        { id: null, manual: true, agent: {} as Agent },
      ),
    ).toBe(false);
  });
});
