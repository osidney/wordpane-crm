import type { PortalSummary } from "./portal-summary";
export type PortalResult = {
  href: string;
  title: string;
  detail: string;
  group: string;
  kind?: string;
};
export function indexSummary(summary: PortalSummary) {
  const items: PortalResult[] = [];
  const seen = new Set<string>();
  for (const [group, rows] of [
    ["Pendências", summary.pending],
    ["Agenda", summary.upcoming],
    ["Atividade recente", summary.history],
    ["Registros", summary.searchRows],
  ] as const) {
    for (const { title, detail, kind, href } of rows) {
      const url = kind === "proposta" ? "/portal?guia=propostas" : href;
      const key = JSON.stringify([url, title, detail]);
      if (!seen.has(key)) items.push({ title, detail, kind, href: url, group });
      seen.add(key);
    }
  }
  return items;
}
const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
export function matchPortal(
  query: string,
  sections: PortalResult[],
  items: PortalResult[],
) {
  const q = normalize(query.trim());
  if (!q) return sections;
  const all = [...items, ...sections];
  const direct = all.filter((r) =>
    normalize([r.title, r.detail, r.group, r.kind].join(" ")).includes(q),
  );
  if (direct.length) return direct;
  const rules: [RegExp, RegExp][] = [
    [/penden|resolver/, /penden/],
    [/nota fiscal|notas fiscais/, /notas fiscais/],
    [/venc|fatura|cobran|paga|boleto|pix/, /fatura|financeiro/],
    [/reuniao|agend|compromisso/, /reuniao|agenda/],
    [/certific/, /certific|meus cursos/],
    [/curso|aula|trilha/, /curso/],
    [/orcament/, /orcamento/],
    [/propost/, /proposta/],
    [/contrato|assina/, /contrato/],
    [/servico/, /servico/],
    [/senha|cadastro|perfil|whatsapp|seguranca|foto/, /minha conta/],
    [/suporte|ajuda|solicita|atend/, /solicitacoes/],
  ];
  const rule = rules.find(([pattern]) => pattern.test(q))?.[1];
  return rule
    ? all.filter((r) =>
        rule.test(normalize([r.title, r.detail, r.group, r.kind].join(" "))),
      )
    : [];
}

export function guideAnswer(
  topic: string,
  sections: PortalResult[],
  items: PortalResult[],
) {
  const q = normalize(topic);
  const allowed = (key: string) =>
    sections.some((r) => r.href === "/portal?guia=" + key);
  if (!q) return "";
  if (/penden/.test(q)) {
    const n = items.filter((r) => r.group === "Pendências").length;
    return n === 0
      ? "Não há pendências registradas no painel."
      : n === 1
        ? "Você tem uma pendência. Abra o item para resolver."
        : "Você tem " + n + " pendências. Abra um item para resolver.";
  }
  if (
    /fatura|pagamento|venc|cobran|boleto|pix/.test(q) &&
    allowed("financeiro")
  ) {
    const invoices = items.filter(
      (i) => i.kind === "fatura" && i.group === "Pendências",
    );
    return (
      (invoices.length
        ? "Cobranças em aberto no painel: " + invoices.length + "."
        : "Não encontrei cobranças abertas no painel.") +
      " Confira também as assinaturas e faturas externas em Financeiro."
    );
  }
  if (/reuniao|compromiss/.test(q)) {
    const next = items.find((i) => i.kind === "reuniao");
    return next
      ? "Próximo compromisso — " + next.title + " · " + next.detail
      : "Não encontrei reunião agendada no painel.";
  }
  if (/certific/.test(q) && allowed("cursos"))
    return "Abra Meus cursos e selecione Certificados para imprimir ou salvar em PDF.";
  if (/senha|seguranca/.test(q))
    return "Em Minha conta, abra Segurança e confirme a troca de senha pelo código enviado ao seu e-mail.";
  if (/ajuda|atendimento|suporte/.test(q) && allowed("solicitacoes"))
    return "Em Solicitações, escolha Nova solicitação para conversar com a equipe.";
  if (/foto/.test(q))
    return "Em Minha conta, escolha Alterar foto. A mudança vale apenas para seu perfil no portal.";
  return "";
}
