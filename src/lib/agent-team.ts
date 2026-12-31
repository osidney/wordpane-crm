import { specialtyKeys } from "./agent-expertise";
import { businessTriggers, humanIntent } from "./agent-handoff";
import type { RoutingPause } from "./agent-pause";
import { hasDirect } from "./agent-direct";
import { z } from "zod";
import {
  graphErrors,
  restrictAgent,
  graphSchema,
  normalize,
  matches,
  walkGraph,
  type GraphRun,
} from "./agent-graph";

export const tools = {
  history: "Histórico da conversa",
  ficha: "Consultar ficha de qualificação",
  knowledge: "Conhecimento compartilhado",
  catalog: "Consultar catálogo",
  qualify: "Atualizar qualificação",
  stage: "Mover negociação",
  task: "Criar tarefa",
  followup: "Programar follow-up",
  booking: "Agendar com confirmação",
  offer: "Preparar proposta",
  billing: "Cobrar oferta autorizada",
  discount: "Propor desconto",
  voice: "Responder por voz",
  images: "Analisar imagens recebidas",
  attachPdf: "Sugerir PDF com aprovação humana",
  documents: "Ler PDF, DOCX e TXT recebidos",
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
export const agentSchema = z.object({
  id,
  name: id,
  role: id,
  enabled: z.boolean(),
  tone: short,
  model: short,
  instructions: z.string().max(6000),
  knowledge: z.string().max(12000),
  permissions: z.array(toolKey).max(17),
  policy: z
    .object({
      specialty: z.enum(specialtyKeys),
      template: z.string().regex(/^[a-z]{2,32}$/),
      businessModules: z.array(z.enum(["agro","projects","agency","aesthetics","barber","petshop","legal","food","clinic"])).max(9),
      businessActions: z.array(z.enum(["agro","projects","agency","aesthetics","barber","petshop","legal","food","clinic"])).max(9),
      hidePortrait: z.boolean(),
      photo: z
        .string()
        .max(45000)
        .regex(/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/),
      memory: z.boolean(),
      goals: z.object({
        replies: z.int().min(0).max(1000000),
        wins: z.int().min(0).max(1000000),
        seconds: z.int().min(0).max(86400),
      }),
      fallbackModel: short,
      split: z.boolean(),
      sequence: z.boolean(),
      monthlyBudget: z.number().min(0).max(1000000),
      minScore: z.int().min(0).max(100),
      department: short,
      language: short,
      greeting: short,
      goal: z.string().max(600),
      days: z.array(z.int().min(0).max(6)).max(7),
      exceptions: z.array(z.iso.date()).max(365),
      maxTurns: z.int().min(0).max(200),
      length: z.int().min(50).max(2000),
      temperature: z.number().min(0).max(1),
      history: z.int().min(1).max(40),
      inputRate: z.number().nonnegative().max(100000),
      outputRate: z.number().nonnegative().max(100000),
      automatic: z
        .array(
          z.enum([
            "task",
            "qualify",
            "followup",
            "stage",
            "billing",
            "booking",
            "offer",
            "discount",
          ]),
        )
        .max(8),
      destinations: z.array(id).max(100),
      hours: z.int().min(1).max(168),
      voiceMode: z.enum(["off", "incoming"]),
      voiceOutput: z.enum(["audio", "both"]),
      voiceId: z.string().regex(/^[\w-]{0,100}$/),
      speed: z.number().min(0.7).max(1.2),
      documents: z
        .array(z.object({ name: id, body: z.string().min(1).max(30000) }))
        .max(5),
      bookingMode: z.enum(["text", "link", "both", "choice"]),
      bookingHost: id.optional(),
      bookingStage: id.optional(),
      bookingNotice: z.int().min(0).max(72),
      bookingCount: z.int().min(1).max(5),
      bookingDays: z.int().min(1).max(60),
      bookingReschedule: z.boolean(),
      bookingCancel: z.boolean(),
      chargeLimit: z.int().min(0).max(100000000),
      discountPercent: z.int().min(0).max(50),
      delay: z.int().min(0).max(10),
    })
    .partial()
    .optional(),
  cost: z.number().min(0).max(1000),
});
const ruleSchema = z.object({
  graph: graphSchema.optional(),
  id,
  agent: id,
  channel: short,
  city: short.optional(),
  leadPriority: z.enum(["alta", "media", "baja"]).optional(),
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
  members: z.array(id).max(100).optional(),
  source: id,
  target: id,
  targetGroup: id.optional(),
  keywords: id,
  mode: z.enum(["silent", "introduce", "review"]),
  stage: short,
});
export const sceneSchema = z.object({
  channel: id,
  city: short.optional(),
  leadPriority: z.enum(["alta", "media", "baja"]).optional(),
  funnel: short,
  stage: short,
  date: z.iso.date().optional(),
  hour: z.int().min(0).max(23),
  text: z.string().trim().min(1).max(4000),
  previous: short,
});
export type Scene = z.infer<typeof sceneSchema> & { instagramAgent?: string };
const identity = { id, name:id, goal:z.string().trim().max(600) };
const groupSchema = z.object({
  ...identity,
  agents:z.array(id).min(1).max(40),
  ruleIds:z.array(id).max(200),
  linkIds:z.array(id).max(200),
});
const librarySchema = z.object({
  ...identity,
  agents:z.array(agentSchema).min(1).max(40),
  rules:z.array(ruleSchema).max(200),
  links:z.array(linkSchema).max(200),
});
export type Group = z.infer<typeof groupSchema>;
export type GroupSnapshot = z.infer<typeof librarySchema>;
export const configSchema = z
  .object({
    enabled: z.boolean(),
    coordinator: z.object({
      enabled: z.boolean(),
      threshold: z.int().min(1).max(100),
      history: z.int().min(0).max(12),
    }).optional(),
    agents: z.array(agentSchema).max(40),
    groups: z.array(groupSchema).max(40).optional(),
    library: z.array(librarySchema).max(40).optional(),
    channels: z.record(id, z.enum(["human", "observe", "copilot", "auto"])),
    rules: z.array(ruleSchema).max(200),
    links: z.array(linkSchema).max(200),
    critical: z
      .array(
        z.object({
          scene: sceneSchema.extend({
            text: z.string().trim().min(1).max(500),
          }),
          expected: id,
        }),
      )
      .max(20)
      .optional(),
  })
  .refine((c) => {
    const ids = new Set(c.agents.map((a) => a.id));
    return (
      (!c.groups || (new Set(c.groups.map(g=>g.id)).size===c.groups.length &&
        c.groups.every(g=>new Set(g.agents).size===g.agents.length && g.agents.every(a=>ids.has(a))) &&
        new Set(c.groups.flatMap(g=>g.ruleIds)).size===c.groups.flatMap(g=>g.ruleIds).length &&
        new Set(c.groups.flatMap(g=>g.linkIds)).size===c.groups.flatMap(g=>g.linkIds).length)) &&
      (!c.library || (new Set(c.library.map(g=>g.id)).size===c.library.length && JSON.stringify(c.library).length<=1500000)) &&
      !ids.has("human") &&
      ids.size === c.agents.length &&
      c.rules.every((r) => r.agent === "human" || ids.has(r.agent)) &&
      c.links.every(
        (l) =>
          ids.has(l.source) &&
          (l.target === "human" || ids.has(l.target)) &&
          l.source !== l.target,
      )
    );
  }, "Verifique as referências dos agentes.")
  .superRefine((team, ctx) => {
    team.rules.forEach((r, i) => {
      if (!r.graph) return;
      const errors = graphErrors(r.graph, team.agents);
      if (team.rules.some((other, j) => j !== i && other.id === r.id))
        errors.push("O identificador desta regra já está em uso.");
      for (const message of errors)
        ctx.addIssue({ code: "custom", path: ["rules", i, "graph"], message });
    });
  });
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
export type Decision = {
  mode: keyof typeof modes;
  reason: string;
  agent: Agent | undefined;
  link: Link | undefined;
  graphRun?: GraphRun;
  requestedHuman?: boolean;
  pauseReason?: RoutingPause;
  routing?: {
    from: string;
    to: string;
    via: "link" | "graph" | "rule" | "continuation";
    id: string;
    semantic: boolean;
  };
};
type Context = Omit<Scene, "text" | "previous"> &
  Partial<Pick<Scene, "text" | "previous">>;

// A branch may authorize a profile without a standalone rule, but never
// widens an existing profile's connection, stage, hours or calendar.
function targetAllowed(team: Team, rules: Rule[], scene: Context, id: string) {
  const target = team.agents.find((a) => a.id === id);
  return (
    !!target?.enabled &&
    available(target, scene.date) &&
    (!team.rules.some((r) => r.agent === id) ||
      rules.some((r) => r.agent === id))
  );
}

export function eligibleAgent(
  team: Team,
  scene: Context,
  agentId: string,
  run?: GraphRun,
) {
  if (!team.enabled || (team.channels[scene.channel] ?? "human") === "human")
    return false;
  const rules = eligible(team, scene);
  if (!run)
    return rules.some((r) => r.agent === agentId && r.agent !== "human");
  const rule = rules.find((r) => r.id === run.ruleId);
  if (
    !rule?.graph ||
    (run.direct &&
      rule.keywords &&
      !matches(scene.text ?? "", rule.keywords)) ||
    run.agent !== agentId ||
    !targetAllowed(team, rules, scene, agentId)
  )
    return false;
  if (
    scene.text === undefined &&
    rule.graph.nodes.some(
      (n) => n.type === "condition" && n.field === "keywords",
    )
  )
    return false;
  const next = walkGraph(rule.graph, {
    ...scene,
    text: scene.text ?? "",
    previous: scene.previous ?? "",
  });
  return (
    next.agent === agentId &&
    next.direct?.action === run.direct?.action &&
    next.direct?.detail === run.direct?.detail &&
    next.direct?.reply === run.direct?.reply &&
    next.document?.id === run.document?.id &&
    next.document?.name === run.document?.name &&
    JSON.stringify(next.allowTools) === JSON.stringify(run.allowTools) &&
    next.path.length === run.path.length &&
    next.path.every((id, i) => id === run.path[i])
  );
}

export function route(team: Team, scene: Scene, intent = "", contextual = false): Decision {
  const mode = team.channels[scene.channel] ?? "human";
  const stop = (reason: string, pauseReason?: RoutingPause) => ({
    mode,
    reason,
    pauseReason,
    agent: undefined,
    link: undefined,
  });
  if (!team.enabled || mode === "human")
    return stop("Atendimento exclusivo da equipe");
  // Um agente pode participar de duas equipes. Restringir as transferências
  // gerenciadas à regra de origem, preservando os vínculos globais anteriores.
  function inScope(link:Link, rule?:Rule) {
    const owner=team.groups?.find(g=>g.linkIds.includes(link.id));
    return !owner || (!!rule && owner.ruleIds.includes(rule.id));
  }
  const request = humanIntent(scene.text);
  const incidental = request === "mention" || request === "schedule";
  const trigger = (target: string, keywords: string, semantic: boolean) => {
    if (target !== "human") return matches(scene.text, keywords) || semantic;
    // Uma sugestão do classificador não equivale a um pedido de transferência.
    // Mantenha regras de negócio independentes, inclusive em listas mistas.
    const business = businessTriggers(keywords);
    return matches(scene.text, incidental ? business : keywords) ||
      (semantic && !incidental && !!business && business === keywords);
  };
  if (request === "request") {
    const source = eligible(team, scene)
      .sort((x, y) => x.priority - y.priority)
      .find((r) =>
        scene.previous
          ? r.agent === scene.previous
          : !r.keywords || matches(scene.text, r.keywords),
      );
    const human = team.links.find(
      (l) =>
        inScope(l,source) && l.source === source?.agent &&
        l.target === "human" &&
        matches(scene.text, l.keywords),
    );
    return {
      ...stop("Cliente pediu atendimento humano"),
      link: human,
      requestedHuman: true,
    };
  }
  const active = (id: string) =>
    team.agents.find((a) => a.id === id && a.enabled);
  const candidates = eligible(team, scene).sort((a, b) => a.priority - b.priority);
  // A continuidade de uma equipe não muda por uma palavra-chave de outra.
  // Uma passagem explícita ainda pode alcançar uma regra elegível externa.
  const previousRule = scene.previous && candidates.find(r=>r.agent===scene.previous);
  const previousGroup = previousRule && team.groups?.find(g=>g.ruleIds.includes(previousRule.id));
  const rules = previousGroup ? candidates.filter(r=>previousGroup.ruleIds.includes(r.id) ||
    (r.agent==="human" && !r.graph && !team.groups?.some(g=>g.ruleIds.includes(r.id)))) : candidates;
  const first = rules.find((r) =>
    r.keywords
      ? trigger(r.agent, r.keywords, !hasDirect(r) && intent === "rule:" + r.id)
      : true,
  );
  if (first?.agent === "human" && !first.graph)
    return stop(
      "Transferência para a equipe por regra de prioridade " + first.priority,
      "regra_equipe",
    );
  const current = rules.find(
    (r) =>
      r.agent === scene.previous &&
      (!hasDirect(r) || !r.keywords || matches(scene.text, r.keywords)),
  );
  // Only the initial distribution can select a general specialist directly.
  // A change of specialist must use the configured transfer path.
  const specialist = contextual && !previousRule && team.coordinator?.enabled
    ? rules.find(r => !r.graph && r.agent !== "human" && intent === "rule:" + r.id)
    : undefined;
  const preferred = !scene.previous && scene.channel.startsWith("ig:") && scene.instagramAgent
    ? rules.find(r=>!r.graph && !r.keywords && r.agent===scene.instagramAgent && r.agent!=="human")
    : undefined;
  const rule = first?.keywords || first?.graph ? first : (current ?? preferred ?? specialist ?? first);
  if (!rule) return stop("Nenhuma regra disponível neste horário e etapa", "sem_destino");
  const graphRun = rule.graph
    ? { ruleId: rule.id, ...walkGraph(rule.graph, scene) }
    : undefined;
  if (graphRun?.agent === "human")
    return {
      ...stop(
        "Transferência para a equipe por regra de prioridade " + rule.priority,
        "regra_equipe",
      ),
      graphRun,
    };
  if (graphRun && !targetAllowed(team, rules, scene, graphRun.agent))
    return {
      ...stop("Destino indisponível nesta conexão, etapa ou horário", "sem_destino"),
      graphRun,
    };
  const source = current?.agent ?? graphRun?.agent ?? rule.agent;
  const link = team.links.find(
    (l) =>
      inScope(l,current ?? rule) && l.source === source &&
      trigger(l.target, l.keywords, intent === "link:" + l.id),
  );
  const from = current?.agent ?? "";
  if (link) {
    if (link.target === "human")
      return { ...stop("Transferência para a equipe", "regra_equipe"), link };
    const target = active(link.target);
    const targetGroup = team.groups?.find(g=>g.id===link.targetGroup);
    if (!target || !(link.targetGroup ? candidates : rules).some((r) => r.agent === link.target &&
        (!link.targetGroup || (targetGroup?.agents.includes(link.target) && targetGroup.ruleIds.includes(r.id)))))
      return stop("Destino indisponível nesta conexão, etapa ou horário", "sem_destino");
    return {
      mode,
      agent: target,
      routing: {
        from: source,
        to: target.id,
        via: "link",
        id: link.id,
        semantic: !matches(scene.text, link.keywords),
      },
      link,
      reason:
        (active(source)?.name ?? "") +
        " → " +
        target.name +
        " · " +
        transfers[link.mode],
    };
  }
  const semantic =
    !!rule.keywords &&
    !matches(scene.text, rule.keywords) &&
    intent === "rule:" + rule.id;
  const to = graphRun?.agent ?? rule.agent;
  const routing: Decision["routing"] = {
    from,
    to,
    id: rule.id,
    semantic,
    via: graphRun ? "graph" : from === to ? "continuation" : "rule",
  };
  if (graphRun)
    return {
      routing,
      mode,
      agent: restrictAgent(active(graphRun.agent)!, graphRun),
      link: undefined,
      graphRun,
      reason:
        "Prioridade " +
        rule.priority +
        " · Fluxo de " +
        graphRun.path.length +
        " blocos",
    };
  return {
    mode,
    agent: active(rule.agent),
    routing,
    link: undefined,
    reason:
      (from === to
        ? "Continuidade · "
        : from
          ? "Troca de agente · "
          : "Primeiro atendimento · ") +
      "Prioridade " +
      rule.priority +
      " · " +
      (semantic ? "Intenção · " : "") +
      (rule.keywords || "Regra geral"),
  };
}

// Uma volta pode ser legítima. Interrompa apenas a alternância A → B → A → B.
export function repeatedSwitch(recent: string[], next: string) {
  return (
    recent.length >= 3 &&
    !!next &&
    recent.at(-1) !== next &&
    recent.at(-2) === next &&
    recent.at(-3) === recent.at(-1)
  );
}

export function advanceSimulation(
  scene: Scene,
  history: string[],
  agent: string,
  name: string,
  reply: string,
  outcome: "sent" | "approved" | "cancelled" | "rejected",
) {
  const messages = [...history, "Cliente · " + scene.text];
  if (outcome === "sent") messages.push(name + " · " + reply);
  return {
    scene: {
      ...scene,
      text: "",
      previous:
        outcome === "sent" || outcome === "approved" ? agent : scene.previous,
    },
    history: messages.slice(-16),
  };
}

export type Option = { id: string; name: string };
export type Directory = {
  calendarActive?: boolean;
  businessModules?: import("./verticals").VerticalId[];
  members?: Option[];
  channels: Option[];
  funnels: Option[];
  stages: (Option & { funnel: string; kind?: "open" | "won" | "lost" })[];
};
const stepSchema = z.strictObject({
  action: z.enum(["qualify", "task", "stage", "offer", "discount", "followup"]),
  detail: z.string().trim().min(1).max(220),
});
export type PlanStep = z.infer<typeof stepSchema>;
export const outputSchema = z
  .object({
    plan: z.array(stepSchema).min(2).max(5).optional(),
    reply: z.string().trim().min(1).max(2000),
    summary: z.string().max(600),
    action: z.enum([
      "none",
      "human",
      "qualify",
      "stage",
      "task",
      "followup",
      "booking",
      "offer",
      "billing",
      "discount",
    ]),
    detail: z.string().trim().max(220),
  })
  .refine(({ plan, action, detail }) => {
    if (!plan) return true;
    if (action !== plan[0]?.action || detail !== plan[0].detail) return false;
    const kinds = new Set(
      plan.map((step) => (step.action === "discount" ? "offer" : step.action)),
    );
    return (
      !(kinds.has("stage") && kinds.has("followup")) &&
      kinds.size === plan.length &&
      plan.every(
        (step, i) =>
          (step.action !== "stage" || i === plan.length - 1) &&
          (!(step.action === "task" || step.action === "followup") ||
            step.detail.length <= 140),
      )
    );
  }, "Verifique a ordem e as ações da sequência.");
export type Output = z.infer<typeof outputSchema>;
export function allowedPlan(a: Agent, o: Output) {
  return (
    !!a.policy?.sequence &&
    !!o.plan &&
    o.plan.every(
      ({ action }) =>
        a.permissions.includes(action) &&
        (!(action === "discount" || action === "offer") ||
          a.permissions.includes("catalog")) &&
        (action !== "discount" || !!a.policy?.discountPercent),
    )
  );
}
export function review(d: Decision, o: Output, receivedMedia = false) {
  if (!d.agent || o.action === "human") return "human";
  if (d.mode === "observe") return "observed";
  if (
    d.mode === "copilot" ||
    (receivedMedia && o.action !== "none") ||
    d.graphRun?.document ||
    (o.plan &&
      (!allowedPlan(d.agent, o) ||
        o.plan.some((step) => !automatic(d.agent!, step)))) ||
    d.link?.mode === "review" ||
    d.link?.stage ||
    (o.action !== "none" && !automatic(d.agent, o))
  )
    return "pending";
  return "sending";
}

export function eligible(team: Team, scene: Omit<Scene, "text" | "previous">) {
  return team.rules.filter(
    (r) =>
      r.enabled &&
      (r.agent === "human" ||
        team.agents.some(
          (a) => a.enabled && a.id === r.agent && available(a, scene.date),
        )) &&
      (!r.leadPriority || r.leadPriority === scene.leadPriority) &&
      (!r.channel || r.channel === scene.channel) &&
      (!r.city || normalize(r.city) === normalize(scene.city ?? "")) &&
      (!r.funnel || r.funnel === scene.funnel) &&
      (!r.stage || r.stage === scene.stage) &&
      (r.from <= r.until
        ? scene.hour >= r.from && scene.hour < r.until
        : scene.hour >= r.from || scene.hour < r.until),
  );
}

export function available(a: Agent, date?: string) {
  const p = a.policy;
  if (!p?.days && !p?.exceptions?.length) return true;
  if (!date || p.exceptions?.includes(date)) return false;
  return p.days?.includes(new Date(date + "T12:00:00Z").getUTCDay()) ?? true;
}
export function automatic(a: Agent, o: Pick<Output, "action" | "detail">) {
  const p = a.policy;
  return (
    (!["offer", "discount"].includes(o.action) ||
      a.permissions.includes("catalog")) &&
    (["billing", "booking"].includes(o.action) || !!o.detail.trim()) &&
    (o.action !== "billing" || !!p?.chargeLimit) &&
    (o.action !== "discount" || !!p?.discountPercent) &&
    a.permissions.some((x) => x === o.action) &&
    !!p?.automatic?.some((x) => x === o.action) &&
    (o.action !== "stage" || !!p.destinations?.includes(o.detail))
  );
}
