import { z } from "zod";
import type { Agent, Output, Rule } from "./agent-team";

export const directActions = [
  "none",
  "task",
  "qualify",
  "followup",
  "stage",
  "offer",
  "discount",
  "booking",
  "billing",
] as const;

export const directSchema = z.strictObject({
  action: z.enum(directActions),
  detail: z.string().trim().max(220),
  reply: z.string().trim().min(1).max(2000),
});
export type Direct = z.infer<typeof directSchema>;

export const needsDetail = (key: Direct["action"]) =>
  key !== "none" && key !== "booking" && key !== "billing";

export const detailLimit = (key: Direct["action"]) =>
  key === "task" || key === "followup" ? 140 : 220;

export function hasDirect(rule: Pick<Rule, "graph">) {
  return rule.graph?.nodes.some((n) => n.type === "target" && !!n.direct);
}

type Profile = {
  permissions?: readonly string[];
  policy?: Pick<NonNullable<Agent["policy"]>, "length" | "discountPercent">;
};

export function directIssue(
  { action, detail, reply }: Direct,
  profile?: Profile,
  allowed?: readonly string[],
  wait?: number,
) {
  if (!profile) return "Escolha um agente para configurar a ação direta.";
  if (
    action !== "none" &&
    (!profile.permissions?.includes(action) ||
      (allowed && !allowed.includes(action)))
  )
    return "Habilite a ferramenta no perfil e no bloco ou troque a ação direta.";
  if (reply.length > (profile.policy?.length ?? 2000))
    return "Reduza a resposta até o limite do perfil.";
  if (needsDetail(action) !== !!detail || detail.length > detailLimit(action))
    return "Confira o campo de detalhe da ação direta.";
  if (
    (action === "offer" || action === "discount") &&
    !profile.permissions?.includes("catalog")
  )
    return "Permita consultar o catálogo no perfil para preparar propostas.";
  if (action === "discount" && !profile.policy?.discountPercent)
    return "Defina o desconto no perfil do agente.";
  if (wait && ["stage", "followup", "booking", "billing"].includes(action))
    return "Desative o retorno programado antes de usar esta ação.";
}

// Keep the model out of the decision and the arguments. All effects still
// pass through review(), the approval queue and the CRM execution guards.
export function directOutput(agent: Agent, direct: Direct): Output | null {
  const parsed = directSchema.safeParse(direct);
  if (!parsed.success || directIssue(parsed.data, agent)) return null;
  return { ...parsed.data, summary: "Resposta configurada no fluxo." };
}
