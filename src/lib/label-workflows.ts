import { z } from "zod";
export const workflowEvents = {
  message: "Mensagem de texto recebida",
  instagram: "Comentário do Instagram com negociação",
  form: "Formulário vinculado à negociação",
  prospect: "Empresa vinculada a contato",
  stage: "Entrada em etapa do funil",
  proposal: "Proposta publicada",
  accepted: "Proposta aceita",
  contract: "Contrato aceito",
  cancel: "Contrato cancelado",
  overdue: "Cobrança vencida",
  paid: "Pagamento confirmado",
  course: "Acesso a curso concedido",
  certificate: "Certificado emitido",
  conversion: "Conversão de marketing aceita",
  added: "Etiqueta aplicada",
  removed: "Etiqueta removida",
};
export type Trigger = keyof typeof workflowEvents;
export const hasText = (event: Trigger) =>
  [
    "message",
    "instagram",
    "form",
    "proposal",
    "accepted",
    "overdue",
    "paid",
    "certificate",
    "conversion",
  ].includes(event);
export const hasLead = (event: Trigger) =>
  ["instagram", "form", "stage", "conversion"].includes(event);
export const hasLabel = (event: Trigger) =>
  ["added", "removed"].includes(event);
const key = z.string().trim().min(1).max(160);
export const workflowSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    event: z.enum(Object.keys(workflowEvents) as [Trigger, ...Trigger[]]),
    terms: z.array(z.string().trim().min(1).max(80)).max(20),
    require: z.uuid().optional(),
    exclude: z.uuid().optional(),
    sourceLabel: z.uuid().optional(),
    sourceStage: key.optional(),
    add: z.uuid().optional(),
    remove: z.uuid().optional(),
    move: key.optional(),
    assign: key.optional(),
    task: z
      .object({
        title: key,
        hours: z.int().min(1).max(720),
        member: key,
        priority: z.int().min(0).max(3),
      })
      .optional(),
  })
  .strict()
  .refine(
    (c) => c.add || c.remove || c.assign || c.move || c.task,
    "Escolha pelo menos uma ação.",
  )
  .refine(
    (c) =>
      (!c.add || c.add !== c.remove) && (!c.require || c.require !== c.exclude),
    "Escolha etiquetas diferentes.",
  )
  .refine(
    (c) =>
      (!c.assign || c.event === "message") &&
      (!c.move || hasLead(c.event)) &&
      (!c.sourceStage || hasLead(c.event)) &&
      (!c.terms.length || hasText(c.event)) &&
      Boolean(c.sourceLabel) === hasLabel(c.event),
    "Revise o gatilho e as condições.",
  )
  .refine(
    (c) => !c.sourceLabel || ![c.add, c.remove].includes(c.sourceLabel),
    "Use uma etiqueta de destino diferente da origem.",
  )
  .refine(
    (c) => !c.move || c.move !== c.sourceStage,
    "Escolha outra etapa para o destino.",
  );
export type Workflow = z.infer<typeof workflowSchema>;
export type Catalog = {
  marketing: boolean;
  labels: { id: string; name: string; writable?: boolean }[];
  members: { id: string; name: string }[];
  stages: { id: string; name: string; kind: string }[];
  owner: string;
  rules: { id: string; active: boolean; version: number; config: Workflow }[];
  history: {
    id: string;
    name: string;
    state: string;
    summary: string;
    created_at: string;
    event: Trigger;
    contact: string | null;
  }[];
};
