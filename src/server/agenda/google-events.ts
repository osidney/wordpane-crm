import { createHash } from "node:crypto";
import { inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { hhmm, isIsoDate, wallClock } from "@/lib/time/calendar";
import { addDaysISO, eachDateInRange, zonedWallClockToUtc } from "@/lib/time/slots";
import { googleEventLoader } from "./connectors/google";
import type { AgendaEntry } from "./events";
import { googleTimestamp, googlePages, type GoogleCalendarEvent } from "./google-busy";

const maxEntries = 10_000;

// Dias inteiros são datas civis. Só compromissos com hora mudam de dia
// ao trocar o fuso. O fim do intervalo do Google é sempre exclusivo.
function* slices(event: GoogleCalendarEvent, from: string, to: string, zone: string) {
  const start = event.start?.date;
  const end = event.end?.date;
  if (start || end) {
    if (!isIsoDate(start) || !isIsoDate(end) || end <= start) throw Error("Data inválida no Google Agenda.");
    for (const day of eachDateInRange(start < from ? from : start, end > to ? to : addDaysISO(end, -1))) {
      yield { day, time: "", allDay: true };
    }
    return;
  }
  const begins = googleTimestamp(event.start);
  const ends = googleTimestamp(event.end);
  if (ends < begins) throw Error("Intervalo inválido no Google Agenda.");
  const first = wallClock(begins, zone).day;
  const last = wallClock(new Date(Math.max(+begins, +ends - 1)), zone).day;
  const until = wallClock(ends, zone);
  for (const day of eachDateInRange(first < from ? from : first, last > to ? to : last)) {
    const instant = day === first ? begins : zonedWallClockToUtc(day, "00:00", zone)!;
    yield {
      day, allDay: false, instant: +instant,
      time: hhmm(wallClock(instant, zone).minutes),
      endTime: day === until.day ? hhmm(until.minutes) : "24:00",
    };
  }
}

/** Leitura para a Agenda e o Meu Dia. A seleção de horários usa googleBusy separadamente. */
export async function readGoogleAgenda(
  org: string, from: string, to: string, timezone: string, showPublicTitles: boolean,
): Promise<AgendaEntry[]> {
  const start = zonedWallClockToUtc(from, "00:00", timezone)!;
  const end = zonedWallClockToUtc(addDaysISO(to, 1), "00:00", timezone)!;
  const load = await googleEventLoader(org, 5000);
  const events = new Map<string, GoogleCalendarEvent>();
  for await (const page of googlePages(load, start, end, showPublicTitles)) {
    for (const event of page.items ?? []) {
      if (event.status === "cancelled") events.delete(event.id);
      else events.set(event.id, event);
    }
    if (events.size > maxEntries) throw Error("Muitos eventos para exibir neste período.");
  }
  if (events.size === 0) return [];

  // Até uma reunião oculta, cancelada ou remarcada fora da janela deve
  // continuar obedecendo às permissões e à situação do registro no CRM.
  const b = schema.booking;
  const meetings = await getDb().select({ ref: b.externalRef }).from(b)
    .where(scoped(b.organizationId, org, inArray(b.externalRef, [...events.keys()])));
  for (const { ref } of meetings) if (ref) events.delete(ref);

  const entries: AgendaEntry[] = [];
  for (const event of events.values()) {
    const status = event.transparency === "transparent" ? "Livre" : "Ocupado";
    const title = showPublicTitles && event.visibility === "public" ? event.summary?.trim().slice(0, 200) : undefined;
    for (const slice of slices(event, from, to, timezone)) {
      if (entries.length >= maxEntries) throw Error("Muitos eventos para exibir neste período.");
      const id = createHash("sha256").update(JSON.stringify([org, event.id, slice.day])).digest("hex");
      entries.push({
        ...slice, id: `google-${id}`, kind: "google", status, privateEvent: !title,
        name: title || status, description: "Google Agenda", channel: "Google Agenda",
      });
    }
  }
  return entries.sort((a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time));
}
