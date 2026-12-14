import { z } from "zod";

export const tools = {
  history: "Histórico da conversa",
  ficha: "Consultar ficha de qualificação",
  knowledge: "Conhecimento compartilhado",
  catalog: "Consultar catálogo",
  qualify: "Atualizar qualificação",
  stage: "Mover negociação",
  task: "Criar tarefa ou follow-up",
  booking: "Sugerir agendamento",
  offer: "Sugerir proposta",
  billing: "Encaminhar cobrança à equipe",
  discount: "Solicitar desconto",
  voice: "Responder por voz",
};
export const modes = {
  human: "Somente humano",
  observe: "Observação",
  copilot: "Copiloto",
  auto: "Automático",
};
export const transfers = {
  silent: "Silenciosa",
  introduce: "Apresentada",
  review: "Com aprovação",
};
const id = z.string().trim().min(1).max(160);
const short = z.string().trim().max(180);
export const toolKey = z.enum(
  Object.keys(tools) as [keyof typeof tools, ...(keyof typeof tools)[]],
);
const agentSchema = z.object({
  id,
  name: id,
  role: id,
  enabled: z.boolean(),
  tone: short,
  model: short,
  instructions: z.string().max(6000),
  knowledge: z.string().max(12000),
  permissions: z.array(toolKey).max(16),
  cost: z.number().min(0).max(1000),
});
const ruleSchema = z.object({
  id,
  agent: id,
  channel: short,
  city: short.optional(),
  funnel: short,
  stage: short,
  keywords: z.string().max(500),
  from: z.int().min(0).max(23),
  until: z.int().min(1).max(24),
  priority: z.int().min(1).max(999),
  enabled: z.boolean(),
});
const linkSchema = z.object({
  id,
  source: id,
  target: id,
  keywords: id,
  mode: z.enum(["silent", "introduce", "review"]),
  stage: short,
});
export const configSchema = z
  .object({
    enabled: z.boolean(),
    agents: z.array(agentSchema).max(40),
    channels: z.record(id, z.enum(["human", "observe", "copilot", "auto"])),
    rules: z.array(ruleSchema).max(200),
    links: z.array(linkSchema).max(200),
  })
  .refine((c) => {
    const ids = new Set(c.agents.map((a) => a.id));
    return (
      !ids.has("human") &&
      ids.size === c.agents.length &&
      c.rules.every((r) => ids.has(r.agent)) &&
      c.links.every(
        (l) =>
          ids.has(l.source) &&
          (l.target === "human" || ids.has(l.target)) &&
          l.source !== l.target,
      )
    );
  }, "Verifique as referências dos agentes.");
export type Team = z.infer<typeof configSchema>;
export type Agent = Team["agents"][number];
export type Link = Team["links"][number];
export type Rule = Team["rules"][number];
export const empty: Team = {
  enabled: false,
  agents: [],
  channels: {},
  rules: [],
  links: [],
};
export const sceneSchema = z.object({
  channel: id,
  city: short.optional(),
  funnel: short,
  stage: short,
  hour: z.int().min(0).max(23),
  text: z.string().trim().min(1).max(4000),
  previous: short,
});
export type Scene = z.infer<typeof sceneSchema>;
const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
function matches(s: string, keywords: string) {
  return keywords
    .split(",")
    .map(normalize)
    .some((k) => k && (" " + normalize(s) + " ").includes(" " + k + " "));
}
export function route(team: Team, scene: Scene, intent = "") {
  const mode = team.channels[scene.channel] ?? "human";
  const stop = (reason: string) => ({
    mode,
    reason,
    agent: undefined,
    link: undefined,
  });
  if (!team.enabled || mode === "human")
    return stop("Atendimento exclusivo da equipe");
  if (
    matches(
      scene.text,
      "falar com humano,falar com uma pessoa,atendente humano,quero um atendente,falar com atendente,falar com um humano",
    ) ||
    intent === "human"
  )
    return stop("Cliente pediu atendimento humano");
  const active = (id: string) =>
    team.agents.find((a) => a.id === id && a.enabled);
  const rules = eligible(team, scene).sort((a, b) => a.priority - b.priority);
  const first = rules.find((r) =>
    r.keywords
      ? matches(scene.text, r.keywords) || intent === "rule:" + r.id
      : true,
  );
  const current = rules.find((r) => r.agent === scene.previous);
  const source = current?.agent ?? first?.agent;
  if (!source) return stop("Nenhuma regra disponível neste horário e etapa");
  const link = team.links.find(
    (l) =>
      l.source === source &&
      (matches(scene.text, l.keywords) || intent === "link:" + l.id),
  );
  if (link) {
    const target = active(link.target);
    if (!target || !rules.some((r) => r.agent === link.target))
      return stop(
        link.target === "human"
          ? "Transferência para a equipe"
          : "Destino indisponível nesta conexão, etapa ou horário",
      );
    return {
      mode,
      agent: target,
      link,
      reason:
        (active(source)?.name ?? "") +
        " → " +
        target.name +
        " · " +
        transfers[link.mode],
    };
  }
  const rule = first?.keywords ? first : (current ?? first!);
  return {
    mode,
    agent: active(rule.agent),
    link: undefined,
    reason:
      "Prioridade " + rule.priority + " · " + (rule.keywords || "Regra geral"),
  };
}
export type Decision = ReturnType<typeof route>;
export type Option = { id: string; name: string };
export type Directory = {
  channels: Option[];
  funnels: Option[];
  stages: (Option & { funnel: string })[];
};
export const outputSchema = z.object({
  reply: z.string().trim().min(1).max(2000),
  summary: z.string().max(600),
  action: z.enum([
    "none",
    "human",
    "qualify",
    "stage",
    "task",
    "booking",
    "offer",
    "billing",
    "discount",
  ]),
  detail: z.string().max(220),
});
export type Output = z.infer<typeof outputSchema>;
export function review(d: Decision, o: Output) {
  if (!d.agent || o.action === "human") return "human";
  if (d.mode === "observe") return "observed";
  if (
    d.mode === "copilot" ||
    d.link?.mode === "review" ||
    d.link?.stage ||
    o.action !== "none"
  )
    return "pending";
  return "sending";
}

export function eligible(team: Team, scene: Omit<Scene, "text" | "previous">) {
  return team.rules.filter(
    (r) =>
      r.enabled &&
      team.agents.some((a) => a.enabled && a.id === r.agent) &&
      (!r.channel || r.channel === scene.channel) &&
      (!r.city || normalize(r.city) === normalize(scene.city ?? "")) &&
      (!r.funnel || r.funnel === scene.funnel) &&
      (!r.stage || r.stage === scene.stage) &&
      (r.from <= r.until
        ? scene.hour >= r.from && scene.hour < r.until
        : scene.hour >= r.from || scene.hour < r.until),
  );
}
