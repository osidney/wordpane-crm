import { addMonths } from "./calendar";
import { addDaysISO, dayIsoInTz, timeInTz, zonedWallClockToUtc } from "./slots";

export type TaskRecurrence = {
  weekdays?: number[];
  frequency: "days" | "months";
  interval: number;
  leadDays: number;
};

export const recurrenceOptions = [
  { value: "daily", label: "Diária", frequency: "days", interval: 1 },
  { value: "weekly", label: "Semanal", frequency: "days", interval: 7 },
  { value: "fortnight", label: "Quinzenal", frequency: "days", interval: 14 },
  { value: "monthly", label: "Mensal", frequency: "months", interval: 1 },
  { value: "bimonthly", label: "Bimestral", frequency: "months", interval: 2 },
  { value: "quarterly", label: "Trimestral", frequency: "months", interval: 3 },
  { value: "semiannual", label: "Semestral", frequency: "months", interval: 6 },
] as const;

export function occurrenceDates(anchor: Date, index: number, rule: TaskRecurrence, timezone: string) {
  const anchorDay = dayIsoInTz(anchor, timezone);
  const hour = timeInTz(anchor.toISOString(), timezone);
  const offset = index * rule.interval;
  let day = addDaysISO(anchorDay, rule.frequency === "days" ? offset : 0);
  if (rule.weekdays?.length && index>0) {
    const weekday=new Date(anchorDay).getUTCDay();
    const offsets=Array.from({length:7},(_,i)=>i+1).filter(n=>rule.weekdays!.includes((n+weekday)%7));
    day=addDaysISO(anchorDay,7*Math.floor((index-1)/offsets.length)+offsets[(index-1)%offsets.length]!);
  }
  if (rule.frequency === "months") {
    const month = addMonths(anchorDay, offset);
    const last = addDaysISO(addMonths(month, 1), -1);
    const number = Math.min(Number(anchorDay.slice(8)), Number(last.slice(8)));
    day = month.slice(0, 8) + String(number).padStart(2, "0");
  }
  return {
    due: zonedWallClockToUtc(day, hour, timezone)!,
    create: zonedWallClockToUtc(addDaysISO(day, -rule.leadDays), hour, timezone)!,
  };
}
