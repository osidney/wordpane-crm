import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { daysBetween, isIsoDate } from "@/lib/time/calendar";
import type { AgendaEntry } from "./events";
import { agendaEnabled } from "./flag";
import { readGoogleAgenda } from "./google-events";
import type { CalendarSettings } from "./settings";

export type GoogleAgendaResult = {
  entries: AgendaEntry[];
  status: "off" | "ok" | "error";
};

// Apenas leituras simultâneas do mesmo recorte. A disponibilidade para reservas
// usa sua própria consulta ao Google e nunca depende destes dados de exibição.
const pending = new Map<string, Promise<AgendaEntry[]>>();

export async function googleAgendaForRange(
  viewer: SessionContext,
  from: string,
  to: string,
  settings: Pick<CalendarSettings, "connector" | "timezone" | "googleVisibility">,
): Promise<GoogleAgendaResult> {
  if (!agendaEnabled() || !canUseModule(viewer, "calendar") ||
      settings.connector !== "google" || settings.googleVisibility === "hidden") {
    return { entries: [], status: "off" };
  }
  // A maior visualização é um ano bissexto, com as duas datas inclusivas.
  if (!isIsoDate(from) || !isIsoDate(to) || from > to || daysBetween(from, to) > 365) {
    return { entries: [], status: "error" };
  }
  const publicTitles = settings.googleVisibility === "public" && !needsConversationFilter(viewer);
  const { organizationId } = viewer;
  const key = JSON.stringify([organizationId, from, to, settings.timezone, publicTitles]);
  try {
    let request = pending.get(key);
    if (!request) {
      request = readGoogleAgenda(organizationId, from, to, settings.timezone, publicTitles)
        .finally(() => pending.delete(key));
      pending.set(key, request);
    }
    return { entries: await request, status: "ok" };
  } catch {
    // Uma falha de rede ou autorização não pode ocultar a agenda interna.
    // O erro do provedor pode conter dados privados e não sai do servidor.
    return { entries: [], status: "error" };
  }
}
