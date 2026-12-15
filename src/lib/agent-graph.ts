import { documentSchema, type AgentDocument } from "./agent-document";
import { directIssue, directSchema, type Direct } from "./agent-direct";
import { z } from "zod";
import type { Agent, Scene } from "./agent-team";

export const branchTools = [
  "task",
  "followup",
  "stage",
  "qualify",
  "offer",
  "discount",
  "billing",
  "booking",
  "voice",
  "attachPdf",
] as const;
const actions = new Set<string>(branchTools);

export function restrictAgent(agent: Agent, run?: GraphRun): Agent {
  const allowed = run?.allowTools;
  if (!allowed) return agent;
  return {
    ...agent,
    permissions: agent.permissions.filter(
      (key) => !actions.has(key) || allowed.includes(key),
    ),
  };
}

const id = z.string().trim().min(1).max(160);
const nodeSchema = z.discriminatedUnion("type", [
  z.strictObject({
    id,
    type: z.literal("condition"),
    field: z.enum([
      "keywords",
      "leadPriority",
      "city",
      "hour",
      "stage",
      "funnel",
      "channel",
    ]),
    value: z.string().trim().min(1).max(500),
    yes: id,
    no: id,
  }),
  z.strictObject({
    id,
    type: z.literal("target"),
    agent: id,
    allowTools: z
      .array(z.enum(branchTools))
      .max(branchTools.length)
      .refine((items) => new Set(items).size === items.length)
      .optional(),
    document: documentSchema.optional(),
    direct: directSchema.optional(),
    waitMinutes: z.int().min(1).max(43200).optional(),
    followup: z.string().trim().min(1).max(500).optional(),
  }),
]);

export const graphSchema = z.strictObject({
  entry: id,
  nodes: z.array(nodeSchema).min(1).max(20),
});
export type Graph = z.infer<typeof graphSchema>;
export type GraphNode = Graph["nodes"][number];
export type BlockTrace = {
  ms: number;
  failure?: string;
};
export type GraphRun = {
  trace?: BlockTrace[];
  ruleId: string;
  path: string[];
  agent: string;
  allowTools?: string[];
  document?: AgentDocument;
  direct?: Direct;
  waitMinutes?: number;
  followup?: string;
};
type Condition = Extract<GraphNode, { type: "condition" }>;

export const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
export function matches(s: string, keywords: string) {
  const phrase = " " + normalize(s) + " ";
  return keywords
    .split(",")
    .map(normalize)
    .some((k) => k && phrase.includes(" " + k + " "));
}

function timeWindow(s: string) {
  if (!/^\d{1,2}(-\d{1,2})?$/.test(s)) return;
  const [from, end] = s.split("-").map(Number);
  if (from === undefined || from > 23) return;
  const until = end ?? from + 1;
  if (until > 24 || until === from) return;
  return { from, until };
}
function validValue(node: Condition) {
  const v = node.value;
  switch (node.field) {
    case "hour":
      return !!timeWindow(v);
    case "leadPriority":
      return ["alta", "media", "baja"].includes(v);
    case "keywords":
    case "city":
      return !!normalize(v);
    default:
      return !!v.trim();
  }
}

type Profile = { id: string; permissions?: readonly string[]; policy?: Agent["policy"] };
export function graphErrors(
  graph: Graph,
  agents: readonly Profile[],
): string[] {
  const parsed = graphSchema.safeParse(graph);
  if (!parsed.success) {
    if (graph.nodes?.length > 20) return ["Use no máximo 20 blocos."];
    const n = parsed.error.issues[0]?.path[1];
    return [
      typeof n === "number"
        ? "Complete o bloco " + (n + 1) + " e confira os limites dos campos."
        : "Selecione uma entrada e conecte os blocos do fluxo.",
    ];
  }
  const { entry, nodes } = parsed.data;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  if (byId.size !== nodes.length)
    return ["Cada bloco precisa de um identificador único."];
  if (!byId.has(entry)) return ["Selecione um bloco de entrada existente."];
  const errors = new Set<string>(),
    visiting = new Set<string>(),
    seen = new Set<string>();
  function visit(key: string) {
    if (visiting.has(key)) {
      errors.add("O fluxo tem um ciclo. Revise as conexões.");
      return;
    }
    if (seen.has(key)) return;
    const n = byId.get(key);
    if (!n) {
      errors.add("Conecte cada saída a um bloco existente.");
      return;
    }
    seen.add(key);
    const prefix = "Bloco " + (nodes.indexOf(n) + 1) + " · ";
    if (n.type === "target") {
      const profile = agents.find((a) => a.id === n.agent);
      if (n.agent !== "human" && !profile)
        errors.add(
          prefix + "Selecione um agente existente ou a equipe humana.",
        );
      if (n.document) {
        if (!profile?.permissions?.includes("attachPdf") ||
          (n.allowTools && !n.allowTools.includes("attachPdf")))
          errors.add(prefix + "Autorize o PDF no perfil e nas ferramentas do bloco.");
        if (n.waitMinutes || (n.direct && n.direct.action !== "none"))
          errors.add(prefix + "Use o PDF com uma resposta simples, sem ações adicionais ou espera.");
      }
      if (n.direct) {
        const issue = directIssue(n.direct, profile, n.allowTools, n.waitMinutes);
        if (issue) errors.add(prefix + issue);
      }
      if (n.waitMinutes && n.allowTools && !n.allowTools.includes("followup"))
        errors.add(
          prefix + "Permita o follow-up neste destino para usar a espera.",
        );
      if (Boolean(n.waitMinutes) !== Boolean(n.followup))
        errors.add(prefix + "Configure o tempo de espera e o retorno juntos.");
      if (n.waitMinutes && n.agent === "human")
        errors.add(prefix + "Remova a espera do destino humano.");
      if (
        n.waitMinutes &&
        profile?.permissions &&
        !profile.permissions.includes("followup")
      )
        errors.add(prefix + "Autorize o agente a programar follow-up.");
    } else {
      if (!validValue(n))
        errors.add(
          prefix +
            (n.field === "hour"
              ? "Defina uma hora ou intervalo válido, como 9 ou 9-18."
              : "Confira o valor da condição."),
        );
      if (n.yes === n.no)
        errors.add(prefix + "Escolha saídas diferentes para Sim e Não.");
      visiting.add(key);
      visit(n.yes);
      visit(n.no);
      visiting.delete(key);
    }
  }
  visit(entry);
  if (seen.size !== nodes.length)
    errors.add("Conecte ou remova os blocos fora do caminho de entrada.");
  return [...errors];
}

function passes(n: Condition, s: Scene) {
  switch (n.field) {
    case "keywords":
      return matches(s.text, n.value);
    case "city":
      return normalize(n.value) === normalize(s.city ?? "");
    case "hour": {
      const interval = timeWindow(n.value);
      if (!interval) return false;
      const { from, until } = interval;
      return from < until
        ? s.hour >= from && s.hour < until
        : s.hour >= from || s.hour < until;
    }
    default:
      return n.value === s[n.field];
  }
}

// Published graphs are validated. Keep traversal bounded for incomplete drafts.
export function walkGraph(
  graph: Graph,
  scene: Scene,
): Omit<GraphRun, "ruleId"> {
  const path: string[] = [];
  const trace: BlockTrace[] = [];
  const elapsed = (start: number) =>
    Math.max(0, Math.round((performance.now() - start) * 1000) / 1000);
  function stop(failure: string) {
    const last = trace.at(-1);
    if (last) last.failure = failure;
    return { agent: "human", path, trace };
  }
  let current = graph.entry;
  while (path.length < 20 && !path.includes(current)) {
    const start = performance.now();
    const n = graph.nodes.find((b) => b.id === current);
    if (!n) return stop("Saída sem bloco de destino.");
    path.push(n.id);
    if (n.type === "target") {
      const { agent, waitMinutes, followup } = n;
      const result: Omit<GraphRun, "ruleId"> = { agent, path, trace };
      if (n.document && agent !== "human") result.document = n.document;
      if (n.direct && agent !== "human") result.direct = n.direct;
      if (n.allowTools && agent !== "human")
        result.allowTools = [...n.allowTools];
      if (
        waitMinutes &&
        followup &&
        agent !== "human" &&
        (!n.allowTools || n.allowTools.includes("followup"))
      )
        Object.assign(result, { waitMinutes, followup });
      trace.push({ ms: elapsed(start) });
      return result;
    }
    if (!validValue(n)) {
      trace.push({ ms: elapsed(start) });
      return stop("Condição inválida.");
    }
    current = passes(n, scene) ? n.yes : n.no;
    trace.push({ ms: elapsed(start) });
  }
  return stop(path.includes(current) ? "Ciclo no fluxo." : "Limite de blocos atingido.");
}
