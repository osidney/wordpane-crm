import { z } from "zod";
import { actions } from "./management";

export const missionAreas = {
  sales: "Comercial e propostas",
  support: "Atendimento",
  prospecting: "Prospecção",
  productivity: "Tarefas",
  agenda: "Agenda",
  finance: "Financeiro",
  projects: "Projetos",
  contracts: "Contratos",
  marketing: "Campanhas",
  editorial: "Redes sociais",
  academy: "Cursos",
  success: "Portal do cliente",
  services: "Serviços e planos",
  ads: "Anúncios",
  onboarding: "Pós-venda",
  relationship: "Relacionamento",
} as const;
export const missionActions = actions;
export const missionModes = ["observe", "copilot", "auto"] as const;
const permission = z.enum(["block", "ask", "auto"]);
const revision = z.int().positive();
const id = z.uuid();
export const missionPlan = z
  .strictObject({
    goal: z.string().trim().min(3).max(400),
    scope: z.string().trim().max(160).optional(),
    area: z.enum(
      Object.keys(missionAreas) as [
        keyof typeof missionAreas,
        ...(keyof typeof missionAreas)[],
      ],
    ),
    mode: z.enum(missionModes),
    permissions: z.strictObject({
      task: permission,
      priority: permission,
      stage: permission,
      assign: permission,
      followup: permission,
    }),
    limit: z.int().min(1).max(100),
    budget: z.int().min(0).max(1000000),
    deadline: z.iso.date(),
    target: z.int().min(1).max(10000),
    from: z.int().min(0).max(23),
    until: z.int().min(1).max(24),
  })
  .refine((v) => v.until > v.from, "O término precisa ser depois do início.");
export type MissionPlan = z.infer<typeof missionPlan>;
export type Mission = MissionPlan & {
  id: string;
  active: boolean;
  completed: number;
  created: string;
  revision: number;
};
export type MissionDecision = {
  id: string;
  missionId: string;
  agent: string;
  state: "pending" | "done" | "dismissed" | "observed" | "blocked" | "undone";
  title: string;
  detail: string;
  href: string;
  action: keyof typeof missionActions;
  created: string;
  reason: string;
  reversible: boolean;
};
export type MissionState = {
  spendCents: number;
  revenueCents: number;
  won: number;
  paused: boolean;
  missions: Mission[];
  decisions: MissionDecision[];
  preview?: MissionDecision[];
};
export const missionCommand = z.discriminatedUnion("op", [
  z.strictObject({ op: z.enum(["load", "scan"]) }),
  z.strictObject({ op: z.literal("pause"), paused: z.boolean() }),
  z.strictObject({ op: z.literal("preview"), plan: missionPlan }),
  z.strictObject({ op: z.literal("create"), plan: missionPlan }),
  z.strictObject({ op: z.literal("update"), id, revision, plan: missionPlan }),
  z.strictObject({
    op: z.literal("toggle"),
    id,
    revision,
    active: z.boolean(),
  }),
  z.strictObject({ op: z.enum(["approve", "dismiss", "undo"]), id }),
]);
export type MissionCommand = z.infer<typeof missionCommand>;
export function missionPermission(
  plan: MissionPlan,
  action: keyof typeof missionActions,
) {
  if (action === "review" || plan.mode === "observe") return "observed";
  const p = plan.permissions[action];
  if (p === "block") return "blocked";
  return plan.mode === "auto" && p === "auto" ? "auto" : "pending";
}

export const missionTeams: Record<keyof typeof missionAreas, string[]> = {
  sales: ["Caio", "Rafael"],
  support: ["Sofia", "Nina"],
  prospecting: ["Lia", "Caio"],
  productivity: ["Daniel"],
  agenda: ["Clara", "Theo"],
  finance: ["Laura", "Felipe"],
  projects: ["Daniel", "Helena"],
  contracts: ["Beatriz"],
  marketing: ["Enzo"],
  editorial: ["Maya"],
  academy: ["Lucas"],
  success: ["Lucas", "Nina"],
  services: ["Gabriel"],
  ads: ["Enzo"],
  onboarding: ["Mariana"],
  relationship: ["Alice", "Bruno"],
};
