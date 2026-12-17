import { describe, expect, it, vi } from "vitest";
import type { Agent, Team } from "@/lib/agent-team";
import { learningDraft, redactLearning } from "@/lib/agent-learning";
import {
  collectLearning,
  listLearning,
  reviewLearning,
} from "@/server/ai/team-learning";
const sql = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db", () => ({ getSql: () => sql }));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ ENCRYPTION_KEY: Buffer.alloc(32, 3).toString("base64") }),
}));

describe("aprendizado supervisionado", () => {
  it("oculta dados de identificação e canais de contato", () => {
    const clean = redactLearning(
      "José, meu nome é Maria. Ana@site.org +55 (51) 90000-0001 CPF 123.456.789-01 https://site.org/login?token=123",
      "José Silva",
    );
    expect(clean).not.toMatch(/José|Maria|Ana|site|90000|123/);
    expect(clean).toContain("[oculto]");
  });

  it("gera e reverte a orientação no rascunho sem tocar nas demais regras", () => {
    const team = {
      agents: [
        { id: "a", instructions: "Olá" },
        { id: "b", instructions: "Outro" },
      ],
    } as Team;
    const next = learningDraft(team, "a", "Pergunte o prazo.")!;
    expect(next.agents[0]!.instructions).toContain("Pergunte o prazo.");
    expect(team.agents[0]!.instructions).toBe("Olá");
    expect(next.agents[1]).toBe(team.agents[1]);
    expect(learningDraft(next, "a", "Pergunte o prazo.")).toBeNull();
    expect(learningDraft(next, "a", "Pergunte o prazo.", true)).toEqual(team);
    expect(learningDraft(team, "a", "a".repeat(6000))).toBeNull();
    expect(learningDraft(team, "ausente", "Teste")).toBeNull();
  });
  it("agrupa perguntas parecidas e registra conteúdo e trilha cifrados", async () => {
    const input = { agent: "ag", revision: 2, name: "José" };
    for (const text of ["José, qual o PREÇO?", "José, qual o preço!"]) {
      sql
        .mockResolvedValueOnce([{ ...input, text }])
        .mockResolvedValueOnce([{ turn_id: "t" }]);
      expect(
        await collectLearning(
          "org",
          "t",
          "u",
          "Correção",
          "Consultar tabela",
          "Não sei",
        ),
      ).toBe(true);
    }
    const first = sql.mock.calls[1]!;
    expect(first[6]).toBe(sql.mock.calls[3]![6]);
    expect(first[7]).not.toContain("tabela");
    sql.mockResolvedValueOnce([{ turn_id: "t" }]);
    expect(
      await reviewLearning(
        "org",
        "t",
        "Ana",
        "approved",
        "Revisão",
        "Confira o catálogo",
        2,
        "u",
        {
          id: crypto.randomUUID(),
          agent: { id: "ag", instructions: "" } as Agent,
        },
      ),
    ).toBe(true);
    const trail = sql.mock.calls[4]![2];
    expect(trail).not.toContain("catálogo");
    sql.mockResolvedValueOnce([
      { content: JSON.parse(first[7]), trail: [JSON.parse(trail)] },
    ]);
    const [item] = await listLearning("org", "approved", "ag", 0);
    expect(item.question).toBe("[oculto], qual o PREÇO?");
    expect(item.trail[0]).toMatchObject({
      actor: "Ana",
      revision: 2,
      text: "Confira o catálogo",
    });
  });
  it("não salva sugestões sem uma interação válida na organização", async () => {
    sql.mockResolvedValueOnce([]);
    expect(await collectLearning("outra", "id", "u", "Dúvida")).toBe(false);
  });
});
