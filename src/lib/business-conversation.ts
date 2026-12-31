import { verticalCatalog, type VerticalId } from "./verticals";

export const conversationBusinesses = { ...verticalCatalog, gym: { name: "Academias", path: "/academias" } };
export type ConversationBusiness = VerticalId | "gym";

export type BusinessConversationRecord = {
  id: string;
  title: string;
  detail: string;
  status?: string;
  tone?: "active" | "attention" | "neutral";
  date?: { label: string; value: string; dayOnly?: boolean };
  href: string;
};

export type BusinessConversationGroup = {
  module: ConversationBusiness;
  records: BusinessConversationRecord[];
};

// O Financeiro aparece apenas na conversa, fora do catálogo das verticais e dos agentes.
export type InboxRecordGroup = BusinessConversationGroup | {
  module: "inter";
  records: BusinessConversationRecord[];
};

export function businessDate(record:BusinessConversationRecord,timezone:string) {
  let day: string | undefined;
  if(record.date) {
    const value=new Date(record.date.dayOnly?record.date.value.slice(0,10)+"T00:00:00Z":record.date.value);
    if(!Number.isNaN(value.getTime())) day=new Intl.DateTimeFormat("pt-BR",record.date.dayOnly
      ? {dateStyle:"short",timeZone:"UTC"} : {dateStyle:"short",timeStyle:"short",timeZone:timezone}).format(value);
  }
  return day;
}
