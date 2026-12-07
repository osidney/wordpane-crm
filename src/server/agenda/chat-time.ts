import { isIsoDate } from "@/lib/time/calendar";
import { partsInTz, zonedWallClockToUtc } from "@/lib/time/slots";

export function scheduledChatDue(date: string, time: string, timezone: string) {
  if (!isIsoDate(date)) return null;
  const due = zonedWallClockToUtc(date, time, timezone);
  if (!due || due.getTime() <= Date.now() || partsInTz(due.toISOString(), timezone).time !== time) return null;
  return due;
}
