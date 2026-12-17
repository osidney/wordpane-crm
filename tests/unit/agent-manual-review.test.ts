import { expect, it } from "vitest";
import { recoveryPlan } from "@/lib/agent-opportunities";
import { followupInput, isAutomaticFollowup } from "@/lib/followup";
import { learningIssue } from "@/lib/agent-learning";

it.each(["review", "manual"])(
  "planeja uma única revisão com modo %s",
  (mode) => {
    const plan = recoveryPlan("conversa", 24, mode);
    expect(followupInput.parse(plan)).toEqual(plan);
    expect(plan?.steps).toHaveLength(1);
    expect(plan?.steps.some((step) => isAutomaticFollowup(step.mode))).toBe(
      false,
    );
  },
);

it("não cria uma sequência automática ou com prazo inválido", () => {
  for (const mode of ["automatic", "message", "outro"])
    expect(recoveryPlan("conversa", 1, mode)).toBeNull();
  for (const hours of [NaN, 0, -1, 1.2, 721])
    expect(recoveryPlan("conversa", hours, "review")).toBeNull();
});

it("bloqueia orientações inválidas antes de aplicar ao rascunho", () => {
  expect(
    learningIssue("Confirme a agenda disponível antes de oferecer um horário."),
  ).toBe("");
  for (const value of [
    "  ",
    "cliente@exemplo.com",
    "Ligue 11999999999",
    "[oculto]",
    "a\nb",
    "a\rb",
    "x".repeat(2001),
  ])
    expect(learningIssue(value)).toBeTruthy();
});
