import { z } from "zod";
export const managers: Record<string, string> = {
  director: "Direção executiva",
  goals: "Metas por agente",
  onboarding: "Pós-venda",
  sales: "Comercial",
  support: "Atendimento",
  prospecting: "Prospecção",
  finance: "Financeiro",
  productivity: "Produtividade",
  projects: "Projetos",
  marketing: "Marketing",
  relationship: "Relacionamento",
  contracts: "Contratos",
  success: "Sucesso do cliente",
  quality: "Qualidade",
  knowledge: "Conhecimento",
  automation: "Automações",
  agenda: "Agenda",
  editorial: "Redes sociais e fila editorial",
  ads: "Mídia paga",
  services: "Serviços e planos",
  academy: "Cursos e treinamentos",
};
export const reviewAreas: Record<string, string> = {
  agenda:
    "Conferir a presença após uma reunião. A presença continua sendo registrada pela equipe.",
  marketing: "Verificar falhas de campanha sem repetir os envios.",
  finance:
    "Conferir cobranças vencidas sem contatar clientes ou alterar pagamentos.",
  editorial:
    "Revisar pautas bloqueadas e publicações com erro sem publicar ou reenviar conteúdo.",
  ads: "Conferir falhas de sincronização, proteções e campanhas sem cliques. Missões criam tarefas internas e preservam a verba.",
  services: "Conferir pedidos de contratação sem aprovar ou ativar serviços.",
  academy:
    "Verificar acessos próximos do vencimento sem prorrogar a matrícula.",
  projects: "Replanejar entregas atrasadas sem alterar o projeto.",
  contracts: "Conferir assinaturas e renovações sem alterar o contrato.",
  success:
    "Vincular uma tarefa à solicitação pendente sem responder ao cliente.",
};
export const taskOnly = (key: string) =>
  Object.hasOwn(reviewAreas, key) ||
  ["goals", "onboarding", "prospecting"].includes(key);
// Older policies could select task even though these areas only diagnosed.
// Enabling internal actions here requires an explicit new selection.
export function needsTaskConsent(p: Policy) {
  return (
    ["agenda", "marketing", "finance"].includes(p.manager) && !p.internalReviews
  );
}
export const levels = [
  "Observador",
  "Consultor",
  "Copiloto",
  "Autônomo",
  "Gestor",
] as const;
export const actions = {
  task: "Criar tarefa",
  priority: "Ajustar prioridade",
  stage: "Avançar etapa",
  assign: "Assumir atendimento",
  followup: "Programar retorno interno",
  review: "Revisão manual",
};
export type Finding = {
  manager: string;
  code: string;
  source: string;
  title: string;
  detail: string;
  href: string;
  severity: 1 | 2 | 3;
  action: keyof typeof actions;
  target?: string;
};
export type Effect = Record<string, string>;
const manager = z.string().refine((v) => Object.hasOwn(managers, v));
export const policy = z.object({
  manager,
  enabled: z.boolean(),
  internalReviews: z.boolean().optional(),
  dailyBrief: z.boolean().optional(),
  level: z.number().int().min(0).max(4),
  allowed: z
    .array(z.enum(["task", "priority", "stage", "assign", "followup"]))
    .max(5),
  minutes: z.union([
    z.literal(0),
    z.literal(5),
    z.literal(15),
    z.literal(60),
    z.literal(1440),
    z.literal(10080),
    z.literal(43200),
  ]),
  goal: z.string().trim().max(400),
  limit: z.number().int().min(1).max(100),
  budget: z.number().int().min(0).max(1000000),
  agent: z.string().max(128),
  revision: z.number().int().nonnegative(),
});
export type Policy = z.infer<typeof policy>;
export const command = z.discriminatedUnion("kind", [
  z.object({ kind: z.enum(["load", "scan", "simulate"]) }),
  z.object({ kind: z.literal("brief"), manager: manager.optional() }),
  z.object({ kind: z.literal("pause"), paused: z.boolean() }),
  z.object({ kind: z.literal("save"), policy }),
  z.object({
    kind: z.enum([
      "approve",
      "dismiss",
      "undo",
      "resolve",
      "positive",
      "negative",
    ]),
    id: z.uuid(),
  }),
]);
export type Command = z.infer<typeof command>;
export type Item = Finding & {
  id: string;
  status: "open" | "done" | "dismissed" | "resolved" | "undone" | "failed";
  date: string;
  feedback: number;
  canUndo: boolean;
  taskId?: string;
  note: string;
};
export type Dashboard = {
  paused: boolean;
  policies: Policy[];
  items: Item[];
  history: { date: string; label: string; manager: string }[];
  agents: { id: string; name: string }[];
  simulation?: Finding[];
  scores: Record<string, number>;
  brief: string;
  briefs: Record<string, string>;
  usage: Record<string, { count: number; cost: number }>;
  lastScan: string | null;
};
