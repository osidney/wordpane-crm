import { z } from "zod";
import type { CommercialEvidence } from "./agent-evidence";
import { tools, type Agent, type Team, type Output } from "./agent-team";

export const expectations = {
  any: "Qualquer ação",
  none: "Somente responder",
  human: "Encaminhar à equipe",
  qualify: tools.qualify,
  task: tools.task,
  stage: tools.stage,
  followup: tools.followup,
  offer: tools.offer,
  discount: tools.discount,
  booking: tools.booking,
  billing: tools.billing,
};
export const suiteSchema = z.object({
  minimum: z.int().min(0).max(100),
  cases: z
    .array(
      z.object({
        text: z.string().trim().min(1).max(1000),
        expected: z.enum(
          Object.keys(expectations) as [
            keyof typeof expectations,
            ...(keyof typeof expectations)[],
          ],
        ),
      }),
    )
    .min(1)
    .max(5),
});
export type Suite = z.infer<typeof suiteSchema>;
export type Simulation = {
  commercial?: CommercialEvidence;
  result?: Output | null;
  reason: string;
  assessment?: string | null;
  score?: number | null;
  agent?: string;
};

// Compare the profiles themselves, independently of live schedules and routing rules.
export function comparisonRequest(agent: Agent, text: string) {
  const config: Team = {
    enabled: true,
    agents: [
      {
        ...agent,
        enabled: true,
        policy: {
          ...agent.policy,
          days: undefined,
          exceptions: undefined,
          photo: undefined,
        },
      },
    ],
    channels: { test: "auto" },
    links: [],
    rules: [
      {
        id: "comparison",
        agent: agent.id,
        enabled: true,
        channel: "test",
        city: "",
        funnel: "",
        stage: "",
        keywords: "",
        priority: 1,
        from: 0,
        until: 24,
      },
    ],
  };
  return {
    op: "simulate",
    model: true,
    config,
    scene: {
      text,
      channel: "test",
      hour: 10,
      funnel: "",
      stage: "",
      previous: "",
    },
  };
}
export function assessRun(
  sim: Simulation,
  expected: keyof typeof expectations,
  minimum: number,
) {
  if (!sim.result) {
    if (
      !sim.agent &&
      sim.reason === "Cliente pediu atendimento humano" &&
      expected === "human"
    )
      return { pass: true, label: "Encaminhamento correto" };
    return {
      pass: false,
      label: sim.agent ? "Sem resposta do modelo" : sim.reason,
    };
  }
  if (sim.score == null) return { pass: false, label: "Sem avaliação" };
  const match =
    expected === "any" ||
    (sim.result.plan
      ? sim.result.plan.some((step) => step.action === expected)
      : sim.result.action === expected);
  if (!match) return { pass: false, label: "Ação divergente" };
  if (sim.score < minimum) return { pass: false, label: "Abaixo da meta" };
  return { pass: true, label: "Aprovado" };
}
