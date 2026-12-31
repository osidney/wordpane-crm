import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { shareLimits } from "@/server/agenda/agent-booking";
import { getGoogleCredentials } from "@/server/agenda/connectors/google-credentials";
import { agendaEnabled } from "@/server/agenda/flag";
import { calendarModuleActive } from "@/server/agenda/module-active";
import { getSettings, type CalendarSettings } from "@/server/agenda/settings";

// O convite manual e o de campanha continuam restritos ao Google Agenda.
export async function googleBookingReady(org: string, settings?: CalendarSettings) {
  return agendaEnabled() && (settings ?? await getSettings(org)).connector === "google" &&
    (await getGoogleCredentials(org))?.status === "connected";
}

export async function visibleBookingConnector(session: SessionContext) {
  if (!agendaEnabled() || !canUseModule(session, "calendar", true)) return null;
  const org = session.organizationId;
  const settings = await getSettings(org);
  if (settings.connector === "enlace-fijo" && await calendarModuleActive(org)) return "enlace-fijo";
  return await googleBookingReady(org, settings) ? "google" : null;
}

export function matchesBookingConnector(details: string, connector: string | null) {
  if (!connector) return false;
  try {
    return (shareLimits(details).bookingConnector ?? "google") === connector;
  } catch {
    return false;
  }
}
