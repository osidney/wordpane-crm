import {
  conversationBusinesses,
  type ConversationBusiness,
} from "./business-conversation";
import type { AgendaEntry } from "@/server/agenda/events";

const paths = new Map(
  (Object.keys(conversationBusinesses) as ConversationBusiness[]).map((id) => [
    conversationBusinesses[id].path,
    id,
  ]),
);

// A mesma entrega pode estar em Produtividade e pertencer a uma agência.
// A origem é independente da categoria da Agenda.
export function businessOrigin(
  entry: Pick<AgendaEntry, "recordHref" | "businessModule">,
) {
  const path = entry.recordHref?.split(/[?#]/, 1)[0];
  return entry.businessModule ?? (path ? paths.get(path) : undefined);
}

export function businessLabel(id: string) {
  return Object.hasOwn(conversationBusinesses, id)
    ? conversationBusinesses[id as ConversationBusiness].name
    : "";
}

export function businessSchedule(module: ConversationBusiness, day?: string) {
  const href = new URLSearchParams({
    vista: day ? "dia" : "programacao",
    modulo: module,
  });
  if (day) href.set("data", day);
  return "/agenda?" + href;
}
