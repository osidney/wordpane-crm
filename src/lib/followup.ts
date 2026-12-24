import { z } from "zod";

export const followupBuilderHref = "/follow-up?guia=cadencias";

export const followupModes = {
  manual: "Manual",
  review: "IA com revisão",
  automatic: "IA automática",
  message: "Mensagem automática",
} as const;

export const followupStates = {
  pending: "Agendado",
  processing: "Preparando",
  sending: "Enviando",
  review: "Aguardando revisão",
  action: "Ação da equipe",
  paused: "Pausado",
  done: "Concluído",
  stopped: "Encerrado",
  uncertain: "Envio a conferir",
} as const;

export const stepSchema = z.object({
  mode: z.enum(["manual", "review", "automatic", "message"]),
  hours: z.number().int().min(1).max(720),
  createTask:z.boolean().optional(),
  message: z.string().trim().min(1, "Escreva a mensagem do retorno.").max(900).optional(),
}).refine(step => step.mode !== "message" || !!step.message, {
  path: ["message"], message: "Escreva a mensagem do retorno.",
});
export const stepsSchema = z.array(stepSchema).min(1).max(3);
export type FollowupStep = z.infer<typeof stepSchema>;
export const isAutomaticFollowup = (mode: FollowupStep["mode"]) => mode === "automatic" || mode === "message";
export type FollowupState = keyof typeof followupStates;
export const approvalSchema = z.object({
  revision: z.int().positive(), agent:z.string().min(1).max(160), anchor:z.string().min(1).max(500),
  stage:z.string().min(1).max(160), authorized:z.literal(true)
});
export type RecoveryApproval=z.infer<typeof approvalSchema>;
export type RecoveryPreview={blocked:string}|{name:string;approval:Omit<RecoveryApproval,"authorized">};
export const followupInput = z.discriminatedUnion("op", [
  z.object({ op: z.literal("create"), conversation: z.string().min(1).max(160),
    title: z.string().trim().min(1).max(140), steps: stepsSchema, recovery: approvalSchema.optional(), owner:z.string().min(1).max(160).optional() }),
  z.object({ op: z.literal("rule"), label:z.uuid().optional(), segment:z.uuid().optional(), stage: z.string().min(1).max(160), funnel: z.string().min(1).max(160).optional(), id: z.uuid().optional(),
    title: z.string().trim().min(1).max(140), steps: stepsSchema }),
  z.object({ op: z.literal("disable"), rule: z.uuid() }),
  z.object({ op: z.literal("permission"), conversation: z.string().min(1).max(160), allowed: z.boolean() }),
  z.object({ op: z.enum(["pause", "resume", "complete", "stop"]), id: z.uuid() }),
  z.object({ op: z.literal("send"), id: z.uuid(), draft: z.string().trim().min(1).max(900) }),
]);
export type FollowupInput = z.infer<typeof followupInput>;

export type FollowupRow = {
  id:string; conversation_id:string; contact:string; owner:string|null; title:string; state:FollowupState;
  step:number; steps:FollowupStep[]; due_at:string; detail:string|null; draft:string|null;
  can_operate:boolean;
  events:Array<{kind:string;detail:string|null;at:string}>;
};
