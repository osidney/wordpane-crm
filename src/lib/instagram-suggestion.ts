import { z } from "zod";
import {
  instagramRuleSchema,
  instagramButtonsSchema,
} from "./instagram-automations";
import type { InstagramStage } from "@/server/instagram/automation-store";

const copy = z
  .string()
  .trim()
  .min(1)
  .max(220)
  .refine((s) => !/(?:https?:|www\.|[\w-]+\.[a-z]{2,}\b|[\w-]+:\/\/)/i.test(s));
export const copySchema = z.object({
  name: copy.pipe(z.string().max(120)),
  product: copy.pipe(z.string().max(160)),
  keywords: z
    .array(copy.pipe(z.string().max(80)))
    .min(1)
    .max(12),
  replies: z.array(copy).min(2).max(5),
  direct: copy,
  button: copy.pipe(z.string().max(20)),
  stage: z.int().nonnegative(),
  agent: z.int().nonnegative().nullable(),
});
export const suggestionInput = z.object({
  caption: z.string().trim().min(1).max(10000),
  link: z
    .string()
    .trim()
    .max(2048)
    .refine(
      (url) =>
        !url ||
        instagramButtonsSchema.safeParse([{ type: "url", label: "Site", url }])
          .success,
    ),
});
export type AgentOption = {
  id: string;
  name: string;
  routes: { stage: string; funnel: string }[];
};
export function matchesStage(
  a: AgentOption,
  s: Pick<InstagramStage, "id" | "funnel_id">,
) {
  return a.routes.some(
    (r) =>
      (!r.stage || r.stage === s.id) && (!r.funnel || r.funnel === s.funnel_id),
  );
}
export function buildSuggestion(
  data: z.infer<typeof copySchema>,
  link: string,
  stages: InstagramStage[],
  agents: AgentOption[],
) {
  const stage = stages[data.stage];
  if (!stage) throw Error("Etapa indisponível");
  const agent = data.agent === null ? undefined : agents[data.agent];
  const rule = instagramRuleSchema.parse({
    name: data.name,
    postId: null,
    product: data.product,
    match: "phrase",
    keywords: [...new Set(data.keywords)],
    repeat: "once",
    publicText: data.replies[0],
    publicVariants: data.replies.slice(1),
    privateText: data.direct,
    buttonMode: "after_reply",
    buttonText: link
      ? "Aqui está o link que você pediu 👇"
      : "Como prefere continuar?",
    buttons: link
      ? [{ type: "url", label: data.button, url: link }]
      : [
          { type: "reply", label: data.button },
          { type: "human", label: "Falar com a equipe" },
        ],
    funnelId: stage.funnel_id,
    entryStageId: stage.id,
    fromStageId: null,
    continuation: null,
    agentId: agent && matchesStage(agent, stage) ? agent.id : undefined,
  });
  return { rule, agentName: rule.agentId ? agent?.name : undefined };
}
