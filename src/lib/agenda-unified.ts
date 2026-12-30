import { businessOrigin } from "./business-agenda";
import type { AgendaEntry } from "@/server/agenda/events";
export const categories = {
  atendimento: "Atendimento",
  comercial: "Comercial",
  marketing: "Marketing",
  financeiro: "Financeiro",
  produtividade: "Produtividade",
  ia: "Agentes de IA",
  negocios: "Negócios",
};
export const group: Record<AgendaEntry["kind"], keyof typeof categories> = {
  message: "atendimento",
  meet: "atendimento",
  return: "atendimento",
  survey: "atendimento",
  sla: "atendimento",
  action: "comercial",
  prospect: "comercial",
  proposal: "comercial",
  outreach: "comercial",
  followup: "comercial",
  call: "comercial",
  campaign: "marketing",
  social: "marketing",
  editorial: "marketing",
  email: "marketing",
  charge: "financeiro",
  billing: "financeiro",
  renewal: "financeiro",
  contract: "financeiro",
  service: "financeiro",
  invoice: "financeiro",
  task: "produtividade",
  google: "produtividade",
  project: "produtividade",
  delivery: "produtividade",
  management: "ia",
  agent: "ia",
  training: "negocios",
  gym: "negocios",
  clinic: "negocios",
  legal: "negocios",
  barber: "negocios",
  petshop: "negocios",
  package: "negocios",
  birthday: "negocios",
  order: "negocios",
};
export const fields = [
  "origem",
  "modulo",
  "categoria",
  "responsavel",
  "agente",
  "canal",
  "situacao",
  "cliente",
  "execucao",
] as const;
export type Field = (typeof fields)[number];
export type Selection = Partial<Record<Field, string>>;
export function values(e: AgendaEntry) {
  return {
    origem: e.kind === "google" ? "Google Agenda" : "CRM",
    modulo: businessOrigin(e),
    categoria: group[e.kind],
    responsavel: e.owner,
    agente: e.agent,
    canal: e.channel,
    situacao: e.status,
    cliente: e.customer,
    execucao: e.automatic ? "Automática" : "Manual ou informativa",
  };
}

/** Bloqueios de dia inteiro precedem os itens sem horário. Não altere a ordem de empates do CRM. */
export function mergeAgendaEntries(local: AgendaEntry[], google: AgendaEntry[]) {
  if (!google.length) return local;
  return [...local, ...google].sort((a, b) =>
    a.day.localeCompare(b.day) ||
    Number(!!b.allDay) - Number(!!a.allDay) ||
    a.time.localeCompare(b.time)
  );
}

export function displayAgendaTime(e: AgendaEntry) {
  if (e.allDay) return "Dia inteiro";
  return e.endTime && e.time ? e.time + " – " + e.endTime : e.time;
}
export function matches(e: AgendaEntry, s: Selection) {
  const v = values(e);
  return fields.every(
    (k) =>
      !s[k] ||
      (k === "canal" && e.channels?.includes(s[k])) ||
      (k === "categoria" && s[k] === "ia" && e.agent) ||
      s[k] === v[k],
  );
}
export const closed = (e: AgendaEntry) =>
  /^(cancelad[oa]|concluíd[oa]|realizada|recebida|confirmada|paga|estornada|publicad[oa]|enviad[oa]|resolvid[oa]|entregue|ausência|mensagem enviada|recebida em dinheiro|excluída)$/i.test(
    e.status,
  );
export const failed = (e: AgendaEntry) =>
  !!e.failed || /falh|erro|recusad|verificar envio/i.test(e.status);
export const late = (e: AgendaEntry) =>
  /atrasad|vencid|em atraso/i.test(e.status);
export const human = (e: AgendaEntry) =>
  !closed(e) &&
  !failed(e) &&
  (!!e.attention ||
    (!e.automatic &&
      /pendente|aguardando|\brevis|atrasad|vencid|aprova/i.test(e.status)));
