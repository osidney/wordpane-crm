import { z } from "zod";
import {
  configSchema,
  repeatedSwitch,
  route,
  type Team,
  type Directory,
  type Scene,
  type Decision,
} from "./agent-team";
import { templates } from "./agent-catalog";
import { installTemplates } from "./agent-install";

const title = z.string().trim().min(2).max(80);
export const teamPrompt = z.object({
  brief: z.string().trim().min(15).max(1500),
});
export const coordinator =
  templates.find((t) => t.slug === "atlas") ??
  templates.find((t) => t.slug === "sofia")!;
export const specialists = templates.filter((t) => t.slug !== coordinator.slug);
export const blueprintSchema = z.strictObject({
  name: title,
  goal: z.string().trim().min(3).max(150),
  specialists: z
    .array(
      z.strictObject({
        slug: z
          .string()
          .refine((slug) => specialists.some((t) => t.slug === slug)),
        reason: z.string().trim().min(3).max(180),
        keywords: z
          .string()
          .trim()
          .min(2)
          .max(120)
          .refine((s) => s.split(",").every((w) => w.trim().length >= 2)),
      }),
    )
    .min(1)
    .max(5)
    .refine((rows) => new Set(rows.map((r) => r.slug)).size === rows.length),
  examples: z.array(z.string().trim().min(2).max(160)).min(1).max(5),
});
export type Blueprint = z.infer<typeof blueprintSchema>;
export type Group = NonNullable<Team["groups"]>[number];
export function buildBlueprint(
  team: Team,
  options: Directory,
  proposal: Blueprint,
) {
  const p = blueprintSchema.parse(proposal);
  if (team.groups?.some((g) => g.name.toLowerCase() === p.name.toLowerCase()))
    throw Error(
      "Já existe uma equipe com esse nome. Altere o nome para continuar.",
    );
  const selection = [
    coordinator,
    ...p.specialists.map((item) => ({
      ...specialists.find((t) => t.slug === item.slug)!,
      keywords: item.keywords,
    })),
  ];
  const installation = installTemplates(team, selection, options, {
    channel: "test",
    stage: "",
    funnel: "",
    member: "",
    company: "",
    mode: "review",
    general: true,
  });
  const group: Group = {
    id: crypto.randomUUID(),
    name: p.name,
    goal: p.goal,
    agents: installation.agents.map((a) => a.id),
    ruleIds: installation.rules.map((r) => r.id),
    linkIds: installation.links.map((l) => l.id),
  };
  const parsed = configSchema.safeParse({
    ...installation.draft,
    groups: [...(team.groups ?? []), group],
  });
  if (!parsed.success)
    throw Error("Confira os limites de equipes e as referências do rascunho.");
  return { draft: parsed.data, group, installation };
}

export function groupScope(team: Team, group: Group): Team {
  return {
    ...team,
    enabled: true,
    channels: { ...team.channels, test: "auto" },
    rules: team.rules.filter((r) => group.ruleIds.includes(r.id)),
    links: team.links.filter((l) => group.linkIds.includes(l.id)),
  };
}

export function simulatePath(
  team: Team,
  scene: Omit<Scene, "previous" | "text">,
  texts: string[],
) {
  const recent: string[] = [];
  const path: { text: string; decision: Decision; loop: boolean }[] = [];
  for (const text of texts) {
    const decision = route(team, {
      ...scene,
      previous: recent.at(-1) ?? "",
      text,
    });
    const loop = repeatedSwitch(recent, decision.agent?.id ?? "");
    path.push({ text, decision, loop });
    if (loop || !decision.agent) break;
    recent.push(decision.agent.id);
    if (recent.length > 3) recent.shift();
  }
  return path;
}
export type Indicator = {
  agent: string;
  threads: number;
  sent: number;
  failed: number;
  pending: number;
  qualified: number;
  proposals?: number;
  received?: number;
  booked: number;
  won: number;
  cost: string | number;
  unpriced?: number;
  closed: number;
  human: number;
  seconds: string | null;
  satisfaction: string | null;
};
export function sharedMembers(group: Group, groups: Group[]) {
  return new Set(
    groups
      .filter((g) => g.id !== group.id)
      .flatMap((g) => g.agents)
      .filter((id) => group.agents.includes(id)),
  );
}

export function groupTotals(
  group: Group,
  metrics: Indicator[],
  groups: Group[],
) {
  const shared = sharedMembers(group, groups);
  const selected = metrics.filter(
    (m) => group.agents.includes(m.agent) && !shared.has(m.agent),
  );
  return selected.reduce(
    (acc, m) => ({
      sent: acc.sent + Number(m.sent),
      human: acc.human + Number(m.human),
      failed: acc.failed + Number(m.failed),
      qualified: acc.qualified + Number(m.qualified),
      proposals: acc.proposals + Number(m.proposals ?? 0),
      received: acc.received + Number(m.received ?? 0),
      pending: acc.pending + Number(m.pending),
      won: acc.won + Number(m.won),
      cost: acc.cost + Number(m.cost ?? 0),
      unpriced: acc.unpriced + Number(m.unpriced ?? 0),
    }),
    {
      sent: 0,
      human: 0,
      failed: 0,
      qualified: 0,
      proposals: 0,
      received: 0,
      pending: 0,
      won: 0,
      cost: 0,
      unpriced: 0,
    },
  );
}
