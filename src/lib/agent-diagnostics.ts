import type { Agent, Team } from "./agent-team";
import { missingPrice } from "./agent-controls";
import { verticalCatalog, type VerticalId } from "./verticals";

export type Facts = {
  provider: string;
  model: string;
  elo: boolean;
  move: boolean;
  stages: {
    id: string;
    funnel: string;
    position: number;
    mode: string;
    permitted: boolean;
  }[];
  charges: boolean;
  asaas: boolean;
  voice: "off" | "incoming" | "always" | "label";
  transcript: boolean;
  accounts: { id: string; key: string; allowed: boolean }[];
  calendar: { ok: boolean; notice: number; name: string; hosts: string[] };
  modules: VerticalId[];
  entries: number;
  sources: { scope: string; target: string | null; total: number }[];
  critical: boolean;
  graded: string[];
};
export type Action =
  | "provider"
  | "profile"
  | "funnels"
  | "agent"
  | "channels"
  | "accounts"
  | "transfers"
  | "lab"
  | "calendar"
  | "finance"
  | "knowledge"
  | "modules"
  | "library"
  | "team";
export type Check = {
  title: string;
  status: "ok" | "review" | "off";
  detail: string;
  action: Action;
};
export type Report = {
  base: Check[];
  agents: { id: string; checks: Check[] }[];
  simulator: boolean;
  revision: number;
};

function check(
  title: string,
  action: Action,
  ok: boolean | null,
  detail: string,
): Check {
  return {
    title,
    action,
    status: ok === null ? "off" : ok ? "ok" : "review",
    detail,
  };
}

export function diagnose(team: Team, facts: Facts) {
  const f = facts;
  const automatic =
    team.enabled && Object.values(team.channels).includes("auto");
  const allowed = f.accounts.filter((c) => c.allowed);
  const base = [
    check(
      "Provedor e modelo",
      "provider",
      !!f.provider && !!f.model,
      f.provider
        ? f.provider + " · " + (f.model || "Escolha um modelo")
        : "Configure uma credencial ativa e escolha o modelo padrão.",
    ),
    check(
      "Perfil geral",
      "profile",
      f.elo,
      f.elo
        ? "Ativado. A central controla as regras de cada canal."
        : "Desativado. O atendimento por IA exige o perfil geral ativo.",
    ),
    check(
      "Central multicanal",
      team.agents.length ? "team" : "library",
      team.enabled && !!team.agents.length,
      !team.agents.length
        ? "Selecione um modelo ou crie seu primeiro agente."
        : team.enabled
          ? "Ativada na configuração analisada."
          : "Desativada. Teste o rascunho antes de ativar.",
    ),
    check(
      "Contas de atendimento",
      "accounts",
      !!allowed.length,
      f.accounts.length
        ? allowed.length +
            " de " +
            f.accounts.length +
            " contas com conexão e política compatíveis."
        : "Conecte uma conta de atendimento.",
    ),
    check(
      "Base da empresa",
      "knowledge",
      f.entries > 0 || f.sources.length > 0 || null,
      f.entries +
        " entradas no perfil geral · " +
        f.sources.reduce((sum, s) => sum + s.total, 0) +
        " fontes ativas. O acesso varia por agente.",
    ),
    check(
      "Cenários críticos",
      "lab",
      automatic ? f.critical : null,
      !automatic
        ? "Exigidos ao publicar a central em modo automático."
        : f.critical
          ? "Prova válida para esta configuração."
          : "Sem prova válida nesta sessão. Execute os cenários antes de publicar.",
    ),
  ];
  const agents = team.agents.map((a) => ({
    id: a.id,
    checks: inspect(team, a, f, automatic),
  }));
  return { base, agents };
}

function inspect(t: Team, a: Agent, f: Facts, automatic: boolean) {
  const p = a.policy;
  const rules = t.rules.filter((r) => r.enabled && r.agent === a.id);
  const channels = f.accounts.filter(
    (c) => c.allowed && rules.some((r) => !r.channel || r.channel === c.id),
  );
  const operating = channels.filter((c) =>
    ["copilot", "auto"].includes(t.channels[c.id] ?? ""),
  );
  const whatsapp = operating.some((c) => c.key.startsWith("wa:"));
  const links = t.links.filter((l) => l.source === a.id);
  const broken = links.some(
    (l) =>
      l.target !== "human" &&
      (!t.agents.some((b) => b.id === l.target && b.enabled) ||
        !t.rules.some(
          (r) =>
            r.enabled &&
            r.agent === l.target &&
            (!l.targetGroup ||
              t.groups?.some(
                (g) =>
                  g.id === l.targetGroup &&
                  g.agents.includes(l.target) &&
                  g.ruleIds.includes(r.id),
              )),
        )),
  );
  const shared = a.permissions.includes("knowledge");
  const sourceCount = shared
    ? f.sources.reduce(
        (n, s) =>
          n +
          (s.scope === "company" ||
          (s.scope === "agent" && s.target === a.id) ||
          (s.scope === "department" &&
            !!s.target &&
            s.target === p?.department?.trim())
            ? s.total
            : 0),
        0,
      )
    : 0;
  const own = (p?.documents?.length ?? 0) + Number(!!a.knowledge.trim());
  const total = own + sourceCount + (shared ? f.entries : 0);
  const required = automatic && a.enabled && !!p?.minScore;
  const checks = [
    check(
      "Perfil e modelo",
      "agent",
      a.enabled && !!f.provider && !!(a.model || f.model),
      (a.enabled ? "Ativado" : "Desativado") +
        " · " +
        (a.model || f.model || "Sem modelo") +
        (a.model ? " (personalizado)" : " (padrão)"),
    ),
    check(
      "Regras e canais",
      "channels",
      !!operating.length,
      !rules.length
        ? "Crie uma regra ativa para este agente."
        : !operating.length
          ? "Sem regra em conta disponível no modo Copiloto ou Automático."
          : rules.length +
            " regras ativas · " +
            operating.length +
            " contas compatíveis. Teste horários, prioridades e condições.",
    ),
    check(
      "Conhecimento do agente",
      shared ? "knowledge" : "agent",
      !!total,
      own +
        " itens próprios · " +
        (shared
          ? f.entries +
            " entradas gerais · " +
            sourceCount +
            (sourceCount === 1 ? " fonte" : " fontes") +
            " no escopo. Confira o conteúdo."
          : "base compartilhada sem permissão."),
    ),
    check(
      "Transferências",
      "transfers",
      links.length ? !broken : null,
      broken
        ? "Há destino desativado ou sem regra ativa."
        : links.length
          ? links.length +
            " vínculos. Simule os destinos no canal e horário desejados."
          : "Sem vínculos personalizados. O pedido de atendimento humano continua disponível.",
    ),
    check(
      "Laboratório",
      "lab",
      required ? f.graded.includes(a.id) : null,
      !required
        ? "Simule uma conversa. A publicação não exige nota para este perfil agora."
        : f.graded.includes(a.id)
          ? "Nota mínima alcançada nesta sessão."
          : "Teste este perfil e alcance " +
            p?.minScore +
            " pontos para publicar.",
    ),
  ];
  if (missingPrice(a))
    checks.push(
      check(
        "Orçamento",
        "agent",
        false,
        "Informe o custo por resposta ou as duas tarifas de tokens.",
      ),
    );
  const voice = a.permissions.includes("voice") && p?.voiceMode !== "off";
  checks.push(
    check(
      "Voz · WhatsApp",
      !voice
        ? "agent"
        : f.voice === "off"
          ? "provider"
          : !whatsapp
            ? "channels"
            : "agent",
      voice ? f.voice !== "off" && whatsapp : null,
      !voice
        ? "Resposta em áudio desativada neste perfil."
        : f.voice === "off"
          ? "Configure o modelo, a voz e a ativação em IA."
          : !whatsapp
            ? "Necessita de uma regra de WhatsApp em Copiloto ou Automático."
            : (p?.voiceMode === "incoming" || f.voice === "incoming"
                ? "Em resposta a áudios"
                : f.voice==="label"?"Para contatos com etiqueta":"Em respostas compatíveis") +
              " · voz " +
              (p?.voiceId ? "personalizada" : "padrão"),
    ),
  );
  if (voice)
    checks.push(
      check(
        "Transcrição de áudio",
        "provider",
        f.transcript,
        f.transcript
          ? "Transcrição habilitada e credencial configurada."
          : "Ative a transcrição e configure o provedor para compreender áudios.",
      ),
    );
  if (a.permissions.includes("stage")) {
    const autoStage = !!p?.automatic?.includes("stage");
    const allowedStages = f.stages.filter((d) =>
      rules.some(
        (r) =>
          (!r.funnel || d.funnel === r.funnel) &&
          f.stages.some(
            (src) =>
              src.funnel === d.funnel &&
              src.position < d.position &&
              (!r.stage || src.id === r.stage),
          ),
      ),
    );
    const targets = allowedStages.filter(
      (d) => !autoStage || p?.destinations?.includes(d.id),
    );
    const approved = targets.filter((d) => d.permitted && d.mode !== "manual");
    const suggestions = approved.filter((d) => d.mode === "suggest").length;
    const missing =
      autoStage &&
      (!p?.destinations?.length ||
        p.destinations.some((id) => !targets.some((d) => d.id === id)));
    checks.push(
      check(
        "Avanço de etapa",
        !f.move ? "profile" : missing ? "agent" : "funnels",
        f.move &&
          !missing &&
          approved.length > 0 &&
          (!autoStage || approved.length === targets.length),
        !f.move
          ? "Habilite Avançar etapa no perfil geral."
          : missing
            ? "Confira os destinos permitidos. Selecione etapas abertas posteriores no funil da regra."
            : !approved.length
              ? "O funil está em modo manual ou sem regra de destino compatível."
              : (autoStage ? "Destinos permitidos" : "Com aprovação humana") +
                " · " +
                suggestions +
                " em Sugestões · " +
                (approved.length - suggestions) +
                " em Automático. Confira critérios da ficha e regras do funil.",
      ),
    );
  }
  const billing = a.permissions.includes("billing");
  const autoBilling = !!p?.automatic?.includes("billing");
  checks.push(
    check(
      "Cobranças · Asaas",
      !billing
        ? "agent"
        : !f.asaas
          ? "finance"
          : autoBilling && !f.charges
            ? "profile"
            : !whatsapp
              ? "channels"
              : "agent",
      billing
        ? f.asaas &&
            whatsapp &&
            (!autoBilling || (f.charges && !!p?.chargeLimit))
        : null,
      !billing
        ? "Sem permissão de cobrança neste perfil."
        : !f.asaas
          ? "Confira a conexão Asaas e o acesso ao Financeiro."
          : autoBilling && !f.charges
            ? "Confira a ferramenta de cobrança no perfil geral."
            : !whatsapp
              ? "Requer um canal de WhatsApp compatível."
              : !autoBilling
                ? "Com aprovação humana. A equipe revisa e gera a cobrança no atendimento."
                : !p?.chargeLimit
                  ? "Defina o limite de cobrança."
                  : "Limite de " +
                    (p.chargeLimit / 100).toLocaleString("pt-BR", {
                      style: "currency",
                      currency: "BRL",
                    }) +
                    ". Requer oferta autorizada e confirmação do cliente.",
    ),
  );
  if (a.permissions.includes("booking")) {
    const hostOk = !p?.bookingHost || f.calendar.hosts.includes(p.bookingHost);
    checks.push(
      check(
        "Agenda",
        hostOk ? "calendar" : "agent",
        hostOk && f.calendar.ok,
        !hostOk
          ? "O responsável selecionado não está na equipe."
          : !f.calendar.ok
            ? "Confira o módulo, os horários e a conexão de " +
              f.calendar.name +
              "."
            : f.calendar.name +
              " · antecedência mínima do agente " +
              Math.max(f.calendar.notice, p?.bookingNotice ?? 0) +
              " h · agenda geral " +
              f.calendar.notice +
              " h.",
      ),
    );
  }
  const assigned = p?.businessModules ?? [];
  const assisted = assigned.filter((m) => p?.businessActions?.includes(m));
  const unavailable = assigned.filter((m) => !f.modules.includes(m));
  const restricted = assigned.some((m) =>
    ["legal", "clinic", "aesthetics"].includes(m),
  );
  const unsupported =
    restricted && !operating.some((c) => t.channels[c.id] === "copilot");
  checks.push(
    check(
      "Módulos de negócio",
      unavailable.length ? "modules" : unsupported ? "channels" : "agent",
      assigned.length ? !unavailable.length && !unsupported : null,
      !assigned.length
        ? "Nenhuma consulta setorial autorizada."
        : unavailable.length
          ? "Indisponíveis para consulta — " +
            unavailable.map((m) => verticalCatalog[m].name).join(", ")
          : assigned.map((m) => verticalCatalog[m].name).join(", ") +
            (assisted.length
              ? ". Operações com confirmação da equipe em " +
                assisted.map((m) => verticalCatalog[m].name).join(", ")
              : ". Somente consulta") +
            (restricted
              ? ". Clínicas, Estéticas e Advocacia exigem Copiloto."
              : "."),
    ),
  );
  return checks;
}
