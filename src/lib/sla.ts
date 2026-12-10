import { z } from "zod";
import type { Channel } from "@/lib/channels";
import { addDaysISO, dayIsoInTz, weekdayKeyOf, zonedWallClockToUtc, type Interval, type WeekdayKey } from "@/lib/time/slots";

const minutes = z.number().int().min(1).max(1440);
const date = z.iso.date();
export const slaSettingsSchema = z.object({
  target: minutes,
  warning: z.number().int().min(0).max(1440),
  businessHours: z.boolean(),
  notifyManagers: z.boolean(),
  holidays: z.array(date).max(150),
  channels: z.partialRecord(z.enum(["whatsapp", "instagram", "messenger", "tiktok"]), minutes),
  teams: z.record(z.uuid(), minutes),
});

export type SlaSettings = z.infer<typeof slaSettingsSchema>;
export const defaultSlaSettings: SlaSettings = {
  target: 15, warning: 5, businessHours: false, notifyManagers: true, holidays: [], channels: {}, teams: {},
};

export type SlaWait = { since: string; warningAt: string; dueAt: string; notify: boolean };
export type SlaStatus = "on-time" | "warning" | "overdue";
export const slaLabels: Record<SlaStatus, string> = {
  "on-time": "No prazo", warning: "Perto de vencer", overdue: "SLA vencido",
};

export function slaStatus(wait: SlaWait, now: number): SlaStatus {
  if (now >= Date.parse(wait.dueAt)) return "overdue";
  return now >= Date.parse(wait.warningAt) ? "warning" : "on-time";
}

export function slaTarget(config: SlaSettings, channel: Channel, teams: string[]) {
  const overrides = teams.flatMap(id => config.teams[id] ?? []);
  return overrides.length ? Math.min(...overrides) : config.channels[channel] ?? config.target;
}

export function slaClock(config: SlaSettings, timezone: string, week: Partial<Record<WeekdayKey, Interval[]>>) {
  const minute = 60_000;
  const holidays = new Set(config.holidays);
  const cache = new Map<string, [number, number][]>();
  const business = config.businessHours && Object.values(week).some(intervals => intervals.length > 0);

  function workingIntervals(day: string) {
    const cached = cache.get(day);
    if (cached) return cached;
    const weekday = weekdayKeyOf(day, timezone);
    const source = weekday && !holidays.has(day) ? week[weekday] ?? [] : [];
    const slots: [number, number][] = [];
    for (const interval of source) {
      const open = zonedWallClockToUtc(day, interval.start, timezone)?.getTime();
      const close = zonedWallClockToUtc(day, interval.end, timezone)?.getTime();
      if (open !== undefined && close !== undefined && close > open) slots.push([open, close]);
    }
    slots.sort((a, b) => a[0] - b[0]);
    const merged: [number, number][] = [];
    for (const [open, close] of slots) {
      const last = merged.at(-1);
      if (last && open <= last[1]) last[1] = Math.max(last[1], close);
      else merged.push([open, close]);
    }
    cache.set(day, merged);
    return merged;
  }

  function after(start: Date, minutes: number): Date {
    if (!business) return new Date(start.getTime() + minutes * minute);
    let remaining = minutes * minute;
    for (let day = dayIsoInTz(start, timezone); ; day = addDaysISO(day, 1)) {
      for (const [open, close] of workingIntervals(day)) {
        const from = Math.max(open, start.getTime());
        if (from >= close) continue;
        if (close - from >= remaining) return new Date(from + remaining);
        remaining -= close - from;
      }
    }
  }

  function seconds(start: Date, end: Date): number {
    if (end <= start) return 0;
    if (!business) return Math.floor((end.getTime() - start.getTime()) / 1000);
    let duration = 0;
    const lastDay = dayIsoInTz(end, timezone);
    for (let day = dayIsoInTz(start, timezone); day <= lastDay; day = addDaysISO(day, 1)) {
      for (const [open, close] of workingIntervals(day)) {
        duration += Math.max(0, Math.min(close, end.getTime()) - Math.max(open, start.getTime()));
      }
    }
    return Math.floor(duration / 1000);
  }

  return { after, seconds };
}
