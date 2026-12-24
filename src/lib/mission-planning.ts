import { missionAreas, type MissionPlan } from "./ai-missions";
import type { Finding } from "./management";
type Area = MissionPlan["area"];
const clean = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
export function scopeFindings(
  plan: Pick<MissionPlan, "area" | "scope">,
  items: Finding[],
) {
  const term = clean(plan.scope ?? "");
  return items.filter(
    (f) =>
      f.manager === plan.area &&
      (!term || clean(f.title + " " + f.detail).includes(term)),
  );
}
const signals: Record<Area, RegExp> = {
  ads: /anuncio|trafego pago|google ads|meta ads/,
  editorial: /instagram|redes sociais|publicac|comentario|postagem|reels?\b/,
  academy: /aluno|treinamento|curso|certificado/,
  success: /portal|solicitac/,
  contracts: /contrato|assinatura digital/,
  finance: /cobran|financeir|inadimpl|pagamento|fatura|boleto/,
  services: /servico|plano mensal/,
  onboarding: /onboarding|pos.venda|boas.vindas/,
  prospecting: /prospect|prospecc|captar|qualificar|novas empresas/,
  marketing: /campanha|email marketing/,
  projects: /projeto|entrega/,
  agenda: /agendar|agenda|reuniao|reunioes|horarios?/,
  support: /atendiment|whatsapp|conversa|sla\b|inbox|mensage/,
  sales: /venda|proposta|negociac|funil|oportunidade|orcamento/,
  relationship: /inativ|relacionamento|reativar|follow.up/,
  productivity: /tarefa|produtividade|atrasad/,
};
export type Suggestion = {
  area: Area;
  target?: number;
  days?: number;
  steps: string[];
  source: "local" | "ai" | "fallback";
};
export function localSuggestion(goal: string, current: Area): Suggestion {
  const text = clean(goal).replace(/(?:r\$|us\$|\$)\s*[\d.,]+/g, "");
  const area =
    (Object.keys(signals) as Area[]).find((a) => signals[a].test(text)) ??
    current;
  const amount = Number(
    text.match(
      /(?:^|\s)(\d{1,5})\s+(?:acoes|tarefas|retornos|ajustes|atendimentos|acompanhamentos)\b/,
    )?.[1],
  );
  const days = Number(
    text.match(/(?:em|por|proximos|durante)\s+(\d{1,3})\s+dias?\b/)?.[1],
  );
  return {
    area,
    target: amount > 0 && amount <= 10000 ? amount : undefined,
    days: days > 0 && days <= 365 ? days : undefined,
    source: "local",
    steps: [
      `Verificar pendências em ${missionAreas[area]}.`,
      "Priorizar os registros mais urgentes dentro do filtro.",
      "Conferir as ações na simulação e acompanhar as decisões.",
    ],
  };
}
export type RadarItem = Pick<
  Finding,
  "href" | "title" | "detail" | "severity" | "action"
> & { area: Area; count: number };
export function groupRadar(items: Finding[]) {
  const map = new Map<Area, RadarItem>();
  for (const { manager, title, detail, href, severity, action } of [
    ...items,
  ].sort((a, b) => b.severity - a.severity)) {
    if (!Object.hasOwn(missionAreas, manager) || !/^\/[a-z0-9-]/i.test(href))
      continue;
    const area = manager as Area,
      exist = map.get(area);
    if (exist) exist.count++;
    else
      map.set(area, { area, title, detail, href, severity, action, count: 1 });
  }
  return Array.from(map.values());
}
