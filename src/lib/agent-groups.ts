import {
  configSchema,
  type Team,
  type Group,
  type GroupSnapshot,
  type Agent,
  type Rule,
  type Link,
} from "./agent-team";

const uid = () => crypto.randomUUID();
export function snapshot(team: Team, g: Group): GroupSnapshot {
  return structuredClone({
    id: g.id,
    name: g.name,
    goal: g.goal,
    agents: g.agents.map((id) => team.agents.find((a) => a.id === id)!),
    rules: team.rules.filter((r) => g.ruleIds.includes(r.id)),
    links: team.links.filter((l) => g.linkIds.includes(l.id)),
  });
}

export function duplicateGroup(
  source: GroupSnapshot,
  existing: Agent[],
): GroupSnapshot {
  const copy = structuredClone(source);
  const ids = new Map(copy.agents.map((a) => [a.id, uid()]));
  const names = new Set(existing.map((a) => a.name.toLowerCase()));
  copy.id = uid();
  copy.name = source.name.slice(0, 150) + " · cópia";
  for (const a of copy.agents) {
    a.id = ids.get(a.id)!;
    const base = a.name;
    for (let i = 2; names.has(a.name.toLowerCase()); i++)
      a.name = base.slice(0, 150) + " " + i;
    names.add(a.name.toLowerCase());
    if (a.policy) {
      a.policy.automatic = [];
      a.policy.businessModules = [];
      a.policy.businessActions = [];
    }
  }
  // Uma cópia não herda canais reais ou destinatários externos.
  copy.rules = copy.rules
    .filter((r) => ids.has(r.agent) || r.agent === "human")
    .map((r) => ({
      ...r,
      id: uid(),
      agent: ids.get(r.agent) ?? "human",
      channel: "test",
      graph: r.graph && {
        ...r.graph,
        nodes: r.graph.nodes.map((n) => {
          if (n.type !== "target") return n;
          const agent = ids.get(n.agent);
          return agent
            ? { ...n, agent }
            : { id: n.id, type: "target" as const, agent: "human" };
        }),
      },
    }));
  copy.links = copy.links
    .filter(
      (l) =>
        !l.targetGroup &&
        ids.has(l.source) &&
        (ids.has(l.target) || l.target === "human"),
    )
    .map((l) => ({
      ...l,
      id: uid(),
      source: ids.get(l.source)!,
      target: ids.get(l.target) ?? "human",
      members: [],
    }));
  return copy;
}

export function savePrivate(team: Team, source: GroupSnapshot): Team {
  const library = [
    ...(team.library ?? []),
    { ...structuredClone(source), id: uid() },
  ];
  if (library.length > 40 || JSON.stringify(library).length > 1500000)
    throw Error(
      "Biblioteca privada cheia. Remova um modelo ou reduza os anexos e retratos.",
    );
  return { ...team, library };
}

export function omitGroup(team: Team, group: Group): Team {
  return {
    ...team,
    groups: team.groups?.filter((g) => g.id !== group.id),
    rules: team.rules.filter((r) => !group.ruleIds.includes(r.id)),
    links: team.links.filter(
      (l) => !group.linkIds.includes(l.id) && l.targetGroup !== group.id,
    ),
  };
}

function merge<T extends Rule | Link>(
  original: T[],
  owned: string[],
  entries: T[],
) {
  const updated = new Map(entries.map((e) => [e.id, e]));
  const result = original.flatMap((e) =>
    !owned.includes(e.id) ? [e] : updated.has(e.id) ? [updated.get(e.id)!] : [],
  );
  return [...result, ...entries.filter((e) => !owned.includes(e.id))];
}

export function applyGroup(team: Team, draft: GroupSnapshot): Team {
  const current = team.groups?.find((g) => g.id === draft.id);
  if (!draft.name.trim() || !draft.agents.length)
    throw Error("Informe o nome e adicione ao menos um agente.");
  if (
    team.groups?.some(
      (g) =>
        g.id !== draft.id &&
        g.name.trim().toLowerCase() === draft.name.trim().toLowerCase(),
    )
  )
    throw Error("Escolha outro nome para diferenciar as equipes.");
  const group = {
    id: draft.id,
    name: draft.name,
    goal: draft.goal,
    agents: draft.agents.map((a) => a.id),
    ruleIds: draft.rules.map((r) => r.id),
    linkIds: draft.links.map((l) => l.id),
  };
  const agents = [
    ...team.agents,
    ...draft.agents.filter((a) => !team.agents.some((t) => t.id === a.id)),
  ];
  if (agents.length > 40)
    throw Error(
      "O limite é de 40 agentes na central. Reutilize perfis já cadastrados.",
    );
  if (
    draft.links.some(
      (l) =>
        !l.keywords.trim() ||
        l.source === l.target ||
        !group.agents.includes(l.source),
    )
  )
    throw Error("Revise as palavras e os destinos das transferências.");
  if (
    draft.rules.some(
      (r) =>
        r.from === r.until ||
        (r.agent !== "human" && !group.agents.includes(r.agent)),
    )
  )
    throw Error("Revise horários e agentes das regras.");
  const next = {
    ...team,
    agents,
    groups: current
      ? team.groups!.map((g) => (g.id === group.id ? group : g))
      : [...(team.groups ?? []), group],
    rules: merge(team.rules, current?.ruleIds ?? [], draft.rules),
    links: merge(team.links, current?.linkIds ?? [], draft.links),
  };
  const validated = configSchema.safeParse(next);
  if (!validated.success)
    throw Error(
      "Revise campos, ramificações e limites da central. " +
        (validated.error.issues.find((i) => i.code === "custom")?.message ??
          ""),
    );
  return validated.data;
}
