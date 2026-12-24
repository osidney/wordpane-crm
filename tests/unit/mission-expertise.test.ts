import { describe, it, expect, vi } from "vitest";
import { missionTeams } from "@/lib/ai-missions";
import { sectorTeams, scenarios } from "@/lib/mission-expertise";
import { learningIssue } from "@/lib/agent-learning";
import { encryptSecret } from "@/lib/crypto";
import { sharedKnowledge } from "@/server/ai/company-memory";
import { compareLearning } from "@/server/ai/learning-lab";
import type { Agent } from "@/lib/agent-team";

const { sql, generate, judge } = vi.hoisted(() => ({
  sql: vi.fn(),
  generate: vi.fn(),
  judge: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ getSql: () => sql }));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ ENCRYPTION_KEY: Buffer.alloc(32, 2).toString("base64") }),
}));
vi.mock("@/server/ai/team-engine", () => ({
  generate,
  meter: () => ({ onUsage: vi.fn() }),
}));
vi.mock("@/server/ai/team-learning", () => ({}));
vi.mock("@/lib/ai", () => ({ chatJson: judge }));

describe("memória empresarial e simulações", () => {
  it("oferece modelos com especialistas e objetivos válidos", () => {
    expect(new Set(sectorTeams.map(([name]) => name)).size).toBe(9);
    for (const [, area, goal, , guard] of sectorTeams) {
      expect(missionTeams[area].length).toBeGreaterThan(0);
      expect((goal + " " + guard).length).toBeLessThanOrEqual(400);
    }
    for (const [, q] of scenarios) expect(learningIssue(q)).toBe("");
  });
  it("lê somente orientações aprovadas da organização e preserva a base", async () => {
    const kb = { question: "Como comprar?", answer: "Pelo portal." };
    sql
      .mockResolvedValueOnce([{ content: encryptSecret("Consultar tabela.") }])
      .mockResolvedValueOnce([kb]);
    const rows = await sharedKnowledge("equipe-1");
    expect(rows[0]?.answer).toBe("Consultar tabela.");
    expect(rows[1]).toEqual(kb);
    expect(sql.mock.calls[0]?.[0].join("")).toContain("state='approved'");
    expect(sql.mock.calls.every((c) => c[1] === "equipe-1")).toBe(true);
  });
  it("simula o rascunho só na segunda resposta e impede regressão", async () => {
    const agent = { id: "a", instructions: "Política original" } as Agent;
    generate.mockResolvedValue({ action: "none", reply: "Certo!" });
    judge.mockResolvedValue({
      ok: true,
      data: { beforeScore: 90, afterScore: 86, assessment: "Piorou." },
    });
    const r = await compareLearning(
      "org",
      agent,
      "Nova regra",
      [{ question: "Qual o prazo?", expected: "Nova regra" }],
      true,
    );
    expect(r.passed).toBe(false);
    expect(generate.mock.calls[0]?.[12]).toBeUndefined();
    expect(generate.mock.calls[1]?.[12]).toBe("Nova regra");
    for (const args of generate.mock.calls) {
      expect(args[1].mode).toBe("copilot");
      expect(args[1].agent).toBe(agent);
      expect(args[3]).toBeUndefined();
      expect(args[8]).toBe("learning");
    }
  });
});
