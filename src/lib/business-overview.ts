import { failed, human, late } from "./agenda-unified";
import { businessOrigin } from "./business-agenda";
import type { ConversationBusiness } from "./business-conversation";
import type { AgendaEntry } from "@/server/agenda/events";

export function businessPage(value?: string) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= 100000 ? parsed : 1;
}

export function businessSearch(value?: string) {
  return typeof value === "string" ? value.trim().slice(0, 100) : "";
}

export function plainBusinessText(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function businessOverview(
  entries: AgendaEntry[],
  modules: ConversationBusiness[],
  today: string,
  query: { modulo?: string; periodo?: string; busca?: string; pagina?: string },
) {
  const moduleId = modules.find(id => id === query.modulo);
  const search = businessSearch(query.busca);
  const text = plainBusinessText(search);
  const period = query.periodo === "hoje" || query.periodo === "atencao" ? query.periodo : "semana";
  const schedule = entries.flatMap(entry => {
    const origin = businessOrigin(entry);
    if (!origin || !modules.includes(origin) || entry.isTest || !entry.recordHref) return [];
    const attention = failed(entry) || human(entry) || late(entry);
    return [{ entry, module: origin, href: entry.recordHref, attention }];
  });
  const found = schedule.filter(({ entry, module }) =>
    (!moduleId || module === moduleId) && (!text ||
      plainBusinessText([entry.name, entry.customer, entry.owner, entry.status].join(" ")).includes(text)),
  );
  const day = found.filter(row => row.entry.day === today);
  const review = found.filter(row => row.attention);
  const filtered = period === "hoje" ? day : period === "atencao" ? review : found;
  const pages = Math.max(1, Math.ceil(filtered.length / 10));
  const page = Math.min(businessPage(query.pagina), pages);
  return {
    schedule, moduleId, search, period, page, pages,
    counts: { semana: found.length, hoje: day.length, atencao: review.length },
    rows: filtered.slice((page - 1) * 10, page * 10),
  };
}
