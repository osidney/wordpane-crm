import { it, expect, vi } from "vitest";
import { checkCritical, criticalPassed } from "@/server/ai/team-critical";
import type { Team } from "@/lib/agent-team";
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ ENCRYPTION_KEY: Buffer.alloc(32, 9).toString("base64") }),
}));
const team: Team = {
  enabled: true,
  channels: { wa: "auto", ig: "copilot" },
  rules: [],
  links: [],
  agents: [],
};
const scene = {
  channel: "wa",
  text: "Oi",
  previous: "",
  funnel: "",
  stage: "",
  hour: 9,
};
it("exige prova da organização, revisão e configuração exatas por 24h", () => {
  const { results, token, until } = checkCritical("org", 3, team);
  expect(results).toMatchObject([
    { channel: "wa", builtin: true, actual: "human", ok: true },
  ]);
  expect(criticalPassed("org", 3, team, token)).toBe(true);
  expect(criticalPassed("org", 3, team)).toBe(false);
  expect(criticalPassed("org", 3, team, token + "a")).toBe(false);
  expect(criticalPassed("outra", 3, team, token)).toBe(false);
  expect(criticalPassed("org", 4, team, token)).toBe(false);
  expect(
    criticalPassed(
      "org",
      3,
      { ...team, critical: [{ scene, expected: "human" }] },
      token,
    ),
  ).toBe(false);
  const clock = vi.spyOn(Date, "now").mockReturnValue(until);
  try {
    expect(criticalPassed("org", 3, team, token)).toBe(false);
  } finally {
    clock.mockRestore();
  }
});
it("não certifica falha nem canal ausente", () => {
  for (const item of [
    { scene, expected: "vendas" },
    { scene: { ...scene, channel: "gone" }, expected: "human" },
  ]) {
    const report = checkCritical("org", 1, { ...team, critical: [item] });
    expect(report.results[1]!.ok).toBe(false);
    expect(report.token).toBeUndefined();
  }
});
it("permite desligar a central ou sair do automático sem aprovação", () => {
  expect(criticalPassed("org", 1, { ...team, enabled: false })).toBe(true);
  expect(
    criticalPassed("org", 1, { ...team, channels: { wa: "observe" } }),
  ).toBe(true);
});

it("simula o encaminhamento mesmo com a central desligada, sem aprovar publicação", () => {
  const draft = { ...team, enabled: false };
  const report = checkCritical("org", 1, draft);
  expect(report.results[0]).toMatchObject({
    builtin: true,
    reason: "Cliente pediu atendimento humano",
    actual: "human",
    ok: true,
  });
  expect(draft.enabled).toBe(false);
  expect(report.token).toBeUndefined();
  expect(criticalPassed("org", 1, team, report.token)).toBe(false);
});
