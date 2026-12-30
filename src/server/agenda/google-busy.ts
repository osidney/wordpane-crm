import { isIsoDate } from "@/lib/time/calendar";
import { zonedWallClockToUtc, type SlotUtc } from "@/lib/time/slots";
import { z } from "zod";

const point = z.object({ dateTime: z.string().optional(), date: z.string().optional(), timeZone: z.string().optional() });
const eventSchema = z.object({
  id: z.string().min(1), status: z.string().optional(), transparency: z.string().optional(),
  start: point.optional(), end: point.optional(),
  summary: z.string().optional(), visibility: z.string().optional(),
});
export type GoogleCalendarEvent = z.infer<typeof eventSchema>;
const page = z.object({
  timeZone: z.string().optional(),
  nextPageToken: z.string().optional(),
  items: z.array(eventSchema).max(2500).optional(),
});

export function googleTimestamp(point: GoogleCalendarEvent["start"]) {
  const value = point?.dateTime;
  if (value && /(?:Z|[+-]\d\d:\d\d)$/i.test(value)) {
    const result = new Date(value);
    if (Number.isFinite(+result)) return result;
  }
  // O Google também admite uma hora de parede com zona IANA explícita.
  const wall = value?.match(/^(\d{4}-\d\d-\d\d)T(\d\d:\d\d)(?::([0-5]\d(?:\.\d+)?))?$/);
  if (wall && point?.timeZone && isIsoDate(wall[1])) {
    const date = zonedWallClockToUtc(wall[1], wall[2]!, point.timeZone);
    if (date) return new Date(+date + Number(wall[3] ?? 0) * 1000);
  }
  throw Error("Horário inválido no Google Agenda.");
}

function instant(value: z.infer<typeof point> | undefined, zone: string) {
  const date = value?.dateTime ? googleTimestamp(value)
    : value?.date ? zonedWallClockToUtc(value.date, "00:00", zone) : null;
  if (!date || !Number.isFinite(date.getTime())) throw Error("Data inválida no calendário");
  return date.toISOString();
}

export async function* googlePages(
  load: (query: URLSearchParams) => Promise<unknown>,
  from: Date, to: Date, showPublicTitles = false,
) {
  const query = new URLSearchParams({
    timeMin: from.toISOString(), timeMax: to.toISOString(), singleEvents: "true",
    maxResults: "2500",
    fields: `timeZone,nextPageToken,items(id,status,transparency,start,end${showPublicTitles ? ",visibility,summary" : ""})`,
  });
  for (let i = 0; i < 20; i++) {
    const data = page.parse(await load(query));
    if (!data.items && !data.timeZone) throw Error("Resposta incompleta do calendário");
    yield data;
    if (!data.nextPageToken) return;
    query.set("pageToken", data.nextPageToken);
  }
  throw Error("Consulta de agenda incompleta");
}

export async function googleBusy(
  load: (query: URLSearchParams) => Promise<unknown>,
  from: Date, to: Date, timezone: string, exclude?: string | null,
) {
  const busy: SlotUtc[] = [];
  for await (const data of googlePages(load, from, to)) {
    for (const event of data.items ?? []) {
      if (event.id === exclude || event.status === "cancelled" || event.transparency === "transparent") continue;
      const zone = data.timeZone || timezone;
      busy.push({ startUtc: instant(event.start, zone), endUtc: instant(event.end, zone) });
    }
  }
  return busy;
}
