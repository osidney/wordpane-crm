import { commercialProfiles, commercialTeam } from "./agent-commercial";
import { segments, slugFor } from "./agent-specialists";
import type { Template } from "./agent-catalog";
import type { CatalogResources } from "./catalog-resources";
import {
  configSchema,
  type Agent,
  type Directory,
  type Link,
  type Rule,
  type Team,
} from "./agent-team";
import { reviewFlow } from "./agent-flow-review";

export const packs: { name: string; focus: string; slugs: string[] }[] = [
  {
    name: "Equipe comercial",
    focus:
      "Qualifique o interesse, apresente propostas e acompanhe o cliente até o pós-venda.",
    slugs: ["lia", "caio", "rafael", "laura", "mariana"],
  },
  {
    name: commercialTeam,
    focus:
      "Pesquise empresas, confira dados, qualifique o interesse e prepare propostas, demonstrações e retornos com apoio da equipe humana.",
    slugs: commercialProfiles.map(({ name }) => slugFor(name)),
  },
  {
    name: "Clínicas e consultórios",
    focus:
      "Receba o paciente, agende e confirme a consulta e acompanhe o atendimento.",
    slugs: ["sofia", "clara", "theo", "mariana"],
  },
  {
    name: "Agências e serviços",
    focus:
      "Entenda o projeto, marque a reunião e organize a entrega após a contratação.",
    slugs: ["lia", "caio", "clara", "rafael", "daniel"],
  },
  {
    name: "Atendimento e suporte",
    focus:
      "Faça a triagem, oriente a solução e encaminhe pedidos de cancelamento.",
    slugs: ["sofia", "nina", "lucas", "bruno"],
  },
  {
    name: "Marketing e Instagram",
    focus:
      "Receba interessados das campanhas, qualifique o contato e encaminhe para vendas.",
    slugs: ["maya", "enzo", "lia", "caio"],
  },
  {
    name: "Equipe financeira",
    focus: "Oriente pagamentos, identifique pendências e acompanhe renovações.",
    slugs: ["laura", "felipe", "beatriz"],
  },
  ...segments.slice(0, -1).map(({ name, profiles }) => ({
    name,
    focus: profiles[0]![4] + " " + profiles.at(-1)![4],
    slugs:
      name === "Imobiliária"
        ? ["sofia", "fernanda", "ricardo", "marcelo"]
        : name === "Educação e matrículas"
          ? ["fernando", "melissa", "aline"]
          : name === "Construção e reformas"
            ? ["carolina", "alberto", "jonas"]
            : name === "Escritório contábil"
              ? ["natalia", "sergio", "renata"]
              : name === "Hotelaria e turismo"
                ? ["aurora", "larissa", "benjamin"]
                : name === "Restaurantes e delivery"
                  ? ["olivia", "pedro", "matheus", "bella"]
                  : [
                      ...profiles.map(([n]) => slugFor(n)),
                      ...(["Venda de veículos", "Energia solar"].includes(name)
                        ? ["rafael"]
                        : []),
                    ],
  })),
  {
    name: "Central de atendimento 24h",
    focus:
      "Direcione solicitações de recepção, suporte e reclamações conforme a disponibilidade da equipe.",
    slugs: ["sofia", "atlas", "nina", "oliver"],
  },
  {
    name: "Experiência do cliente",
    focus: "Acompanhe o primeiro uso, satisfação e risco de cancelamento.",
    slugs: ["esther", "lucas", "eva", "bruno"],
  },
  {
    name: "Operação comercial completa",
    focus:
      "Da triagem ao pós-venda, com consultoria comercial e orientação financeira.",
    slugs: ["atlas", "lia", "caio", "rafael", "laura", "mariana"],
  },
];

export type Bindings = {
  channel: string;
  funnel: string;
  stage: string;
  member: string;
  company: string;
  general?: boolean;
  beforeGeneral?: boolean;
  mode: Link["mode"];
};
export const humanKeywords =
  "falar com humano,falar com uma pessoa,atendente humano,quero um atendente,falar com atendente,falar com um humano";

export function connected(options: Directory) {
  return options.channels.filter((c) => !c.name.endsWith(" · indisponível"));
}

export function assess(selection: Template[], resources: CatalogResources) {
  const needs = (key: Agent["permissions"][number]) =>
    selection.some((t) => t.agent.permissions.includes(key));
  const checks: { label: string; ready: boolean; detail: string }[] = [
    {
      label: "Provedor de IA",
      ready: resources.ai,
      detail: resources.ai
        ? resources.model || "Configurado"
        : "Configure em IA",
    },
  ];
  if (needs("knowledge"))
    checks.push({
      label: "Conhecimento",
      ready: resources.knowledge > 0,
      detail: resources.knowledge
        ? "Itens disponíveis · " + resources.knowledge
        : "Inclua conteúdo da empresa",
    });
  if (needs("catalog"))
    checks.push({
      label: "Catálogo",
      ready: resources.catalog > 0,
      detail: resources.catalog
        ? "Itens disponíveis · " + resources.catalog
        : "Inclua produtos e serviços",
    });
  if (needs("booking")) {
    const notice = Math.max(
      resources.notice,
      ...selection.map((t) => t.agent.policy?.bookingNotice ?? 0),
    );
    const days = Math.min(
      resources.days,
      ...selection.map((t) => t.agent.policy?.bookingDays ?? resources.days),
    );
    checks.push(
      {
        label: "Agenda",
        ready: resources.calendar && notice <= days * 24,
        detail: !resources.calendar
          ? "Configure a Agenda"
          : notice > days * 24
            ? "Revise os prazos na Agenda"
            : "Até " + days + " dias · mínimo de " + notice + " h",
      },
      {
        label: "Google Agenda",
        ready: resources.google,
        detail: resources.google ? "Conectado" : "Conecte para oferecer links",
      },
    );
  }
  if (needs("billing"))
    checks.push({
      label: "Financeiro",
      ready: resources.finance,
      detail: resources.finance
        ? "Revise os limites de cobrança"
        : "Confira a integração financeira",
    });
  return checks;
}

function validate(target: Bindings, options: Directory) {
  if (
    target.channel !== "test" &&
    !connected(options).some((c) => c.id === target.channel)
  )
    throw Error("Escolha uma conexão disponível ou use o Laboratório.");
  if (target.funnel && !options.funnels.some((f) => f.id === target.funnel))
    throw Error("Escolha um funil disponível.");
  if (
    target.stage &&
    !options.stages.some(
      (s) => s.funnel === target.funnel && s.id === target.stage,
    )
  )
    throw Error("Escolha uma etapa deste funil.");
  if (target.member && !options.members?.some((m) => m.id === target.member))
    throw Error("Escolha uma pessoa disponível.");
}

function overlapping(team: Team, { channel, funnel, stage }: Bindings) {
  return team.rules.filter(
    (r) =>
      r.enabled &&
      (!r.channel || r.channel === channel) &&
      (!r.funnel || !funnel || r.funnel === funnel) &&
      (!r.stage || !stage || r.stage === stage),
  );
}

export function generalRule(team: Team, target: Bindings) {
  return overlapping(team, target)
    .filter((r) => !r.keywords && !r.graph && r.agent !== "human")
    .sort((a, b) => a.priority - b.priority)[0];
}

// O instalador só produz um novo rascunho. A ativação e a publicação continuam na central.
export function installTemplates(
  team: Team,
  selection: Template[],
  options: Directory,
  target: Bindings,
) {
  validate(target, options);
  if (
    !selection.length ||
    new Set(selection.map((t) => t.slug)).size !== selection.length
  )
    throw Error("Confira os modelos selecionados.");
  if (selection.length > 1 && (team.groups?.length ?? 0)>=40)
    throw Error("O rascunho permite até 40 equipes.");
  const names = new Set(team.agents.map((a) => a.name.toLowerCase()));
  const agents = selection.map(({ agent, slug }): Agent => {
    let name = agent.name;
    for (let n = 2; names.has(name.toLowerCase()); n++)
      name = agent.name + " " + n;
    names.add(name.toLowerCase());
    const company = target.company.trim();
    return {
      ...agent,
      name,
      id: crypto.randomUUID(),
      enabled: true,
      knowledge: [company && "Empresa atendida: " + company, agent.knowledge]
        .filter(Boolean)
        .join("\n"),
      policy: {
        ...agent.policy,
        template: slug,
        automatic: [],
        destinations: [],
      },
    };
  });
  // Prioridade menor vence. As regras antigas mantêm a precedência nos escopos coincidentes.
  const { channel, funnel, stage, member, mode } = target;
  const prior = overlapping(team, target);
  const start = Math.max(0, ...prior.map((r) => r.priority));
  const enabled =
    channel === "test" || (team.channels[channel] ?? "human") !== "human";
  const rules = agents.map((agent, index): Rule => ({
    id: crypto.randomUUID(),
    agent: agent.id,
    channel,
    funnel,
    stage,
    from: 0,
    until: 24,
    priority: Math.min(999, start + (index || agents.length)),
    keywords:
      index || (selection.length === 1 && !target.general)
        ? selection[index]!.keywords
        : "",
    enabled,
  }));
  // Mesmo quando a prioridade chega ao teto, a regra geral deve ser a última.
  rules.push(rules.shift()!);
  // Em empate o motor preserva a ordem da lista. Não renumerar nenhuma regra existente.
  const ordered = [...team.rules];
  const before = target.beforeGeneral && generalRule(team, target);
  if (before) {
    const insert = rules.filter((r) => r.keywords);
    for (const r of insert) r.priority = before.priority;
    ordered.splice(ordered.indexOf(before), 0, ...insert);
    ordered.push(...rules.filter((r) => !r.keywords));
  } else ordered.push(...rules);
  const links = agents.flatMap((agent, index): Link[] => {
    const handoff: Link = {
      id: crypto.randomUUID(),
      source: agent.id,
      target: "human",
      keywords: humanKeywords,
      members: member ? [member] : [],
      stage: "",
      mode: "review",
    };
    // A equipe pode pular etapas quando o cliente explicita outro assunto.
    // Registre cada destino para aplicar o modo de transferência também nesses casos.
    return [
      handoff,
      ...agents.flatMap((next, j) =>
        index === j
          ? []
          : [
              {
                id: crypto.randomUUID(),
                source: agent.id,
                target: next.id,
                keywords: selection[j]!.keywords,
                stage: "",
                mode,
              },
            ],
      ),
    ];
  });
  const pack = packs.find(
    (p) =>
      p.slugs.length === selection.length &&
      p.slugs.every((slug, i) => slug === selection[i]?.slug),
  );
  const base = pack?.name ?? "Equipe personalizada";
  let groupName = base;
  const used = new Set(team.groups?.map((g) => g.name.toLowerCase()));
  for (let n = 2; used.has(groupName.toLowerCase()); n++)
    groupName = base + " " + n;
  const draft = {
    ...team,
    ...(selection.length > 1
      ? {
          groups: [
            ...(team.groups ?? []),
            {
              id: crypto.randomUUID(),
              name: groupName,
              goal: pack?.focus ?? "",
              agents: agents.map((a) => a.id),
              ruleIds: rules.map((r) => r.id),
              linkIds: links.map((l) => l.id),
            },
          ],
        }
      : {}),
    agents: [...team.agents, ...agents],
    rules: ordered,
    links: [...team.links, ...links],
  };
  if (
    draft.agents.length > 40 ||
    draft.rules.length > 200 ||
    draft.links.length > 200
  )
    throw Error(
      "O rascunho permite até 40 agentes, 200 regras e 200 transferências. Revise a equipe antes de adicionar estes modelos.",
    );
  const parsed = configSchema.safeParse(draft);
  if (!parsed.success)
    throw Error(
      "Configuração inválida. Revise os dados da equipe e do modelo antes de continuar.",
    );
  const issues = reviewFlow(draft).filter((issue) =>
    rules.some((r) => r.id === issue.ruleId),
  );
  return { draft: parsed.data, agents, rules, links, issues, enabled };
}
