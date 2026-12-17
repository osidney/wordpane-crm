import { zonedWallClockToUtc, type SlotUtc } from "@/lib/time/slots";
import { z } from "zod";

const point = z.object({ dateTime: z.string().optional(), date: z.string().optional() });
const page = z.object({
  timeZone: z.string().optional(),
  nextPageToken: z.string().optional(),
  items: z.array(z.object({
    id: z.string(), status: z.string().optional(), transparency: z.string().optional(),
    start: point.optional(), end: point.optional(),
  })).optional(),
});

function instant(value: z.infer<typeof point> | undefined, zone: string) {
  const date = value?.dateTime ? new Date(value.dateTime)
    : value?.date ? zonedWallClockToUtc(value.date, "00:00", zone) : null;
  if (!date || !Number.isFinite(date.getTime())) throw Error("Data inválida no calendário");
  return date.toISOString();
}

export async function googleBusy(
  load: (query: URLSearchParams) => Promise<unknown>,
  from: Date, to: Date, timezone: string, exclude?: string | null,
) {
  const busy: SlotUtc[] = [];
  const query = new URLSearchParams({
    timeMin: from.toISOString(), timeMax: to.toISOString(), singleEvents: "true",
    maxResults: "2500", fields: "timeZone,nextPageToken,items(id,status,transparency,start,end)",
  });
  for (let i = 0; i < 20; i++) {
    const data = page.parse(await load(query));
    if (!data.items && !data.timeZone) throw Error("Resposta incompleta do calendário");
    for (const event of data.items ?? []) {
      if (event.id === exclude || event.status === "cancelled" || event.transparency === "transparent") continue;
      const zone = data.timeZone || timezone;
      busy.push({ startUtc: instant(event.start, zone), endUtc: instant(event.end, zone) });
    }
    if (!data.nextPageToken) return busy;
    query.set("pageToken", data.nextPageToken);
  }
  throw Error("Consulta de agenda incompleta");
}
