import { z } from "zod";
import { addDaysISO, dayIsoInTz, timeInTz, todayInTz } from "@/lib/time/slots";
import type { CalendarSettings } from "./settings";

const limits = z.object({
  bookingStage: z.string().max(160).optional(),
  hostName: z.string().max(200).optional(),
  bookingNotice: z.int().min(0).max(72).optional(),
  bookingDays: z.int().min(1).max(60).optional(),
});
export type BookingLimits = z.infer<typeof limits>;

export function shareLimits(details: string | undefined): BookingLimits {
  return details?.startsWith("agent:") ? limits.parse(JSON.parse(details.slice(6))) : {};
}

export function agentCalendar(settings: CalendarSettings, policy?: BookingLimits): CalendarSettings {
  return {
    ...settings,
    minNoticeHours: Math.max(settings.minNoticeHours, policy?.bookingNotice ?? 0),
    maxDaysAhead: Math.min(settings.maxDaysAhead, policy?.bookingDays ?? settings.maxDaysAhead),
  };
}

export function withinWindow(start: string, settings: CalendarSettings, now: Date) {
  const day = dayIsoInTz(new Date(start), settings.timezone);
  return Date.parse(start) >= now.getTime() + settings.minNoticeHours * 3600000 &&
    day <= addDaysISO(todayInTz(now, settings.timezone), settings.maxDaysAhead);
}

export function normalizeChoice(text: string) {
  return text.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[.!]+$/, "").replace(/\s+/g, " ");
}

// Só aceitar uma escolha inequívoca dentro da oferta. Nunca deduzir por substring.
export function chooseSlot(slots: string[], zone: string, text: string) {
  const value = normalizeChoice(text)
    .replace(/^(?:pode ser|quero|prefiro|confirmo|escolho)(?:,)? /, "")
    .replace(/^(?:a|o|na|no) /, "").replace(/,? por favor$/, "");
  const ordinal = /^(?:opcao |horario )?([1-5]|primeir[oa]|segund[oa]|terceir[oa]|quart[oa]|quint[oa])(?: horario| opcao)?$/.exec(value);
  if (ordinal) {
    if (/^(segunda|quarta|quinta)$/.test(value)) return null;
    const index = Number(ordinal[1]) || ["primeir","segund","terceir","quart","quint"].indexOf(ordinal[1]!.slice(0,-1)) + 1;
    return slots[index - 1] ?? null;
  }
  const match = /^(?:(segunda|terca|quarta|quinta|sexta|sabado|domingo)(?:-feira)? |(\d{1,2})\/(\d{1,2}) )?(?:as )?([01]?\d|2[0-3])(?:h([0-5]\d)?|:([0-5]\d))$/.exec(value);
  if (!match) return null;
  const time = match[4]!.padStart(2,"0") + ":" + (match[5] ?? match[6] ?? "00");
  const matches = slots.filter(s => {
    if (timeInTz(s, zone) !== time) return false;
    const day = dayIsoInTz(new Date(s), zone);
    if (match[2]) return day.slice(5) === match[3]!.padStart(2,"0") + "-" + match[2].padStart(2,"0");
    return !match[1] || ["domingo","segunda","terca","quarta","quinta","sexta","sabado"][new Date(day+"T12:00Z").getUTCDay()] === match[1];
  });
  return matches.length === 1 ? matches[0]! : null;
}

// Only an affirmative, single booking command. Never infer consent from a
// question, an ordinal, a model-generated date or an example in history.
export function requestedMeeting(text: string) {
  return /^(?:(?:oi|ola|por favor),? )?(?:(?:eu )?(?:quero|gostaria de|pode|vamos) )?(?:agende|marque|agendar|marcar|reserve|reservar)(?: (?:uma |a )?(?:reuniao|conversa|call|consulta|horario))?(?: (?:para|pra|no dia|dia))? (hoje|amanha|depois de amanha|\d{1,2}\/\d{1,2}(?:\/\d{4})?)(?:,)? (?:as )?([01]?\d|2[0-3])(?:h([0-5]\d)?|:([0-5]\d))(?:,? por favor)?$/.exec(normalizeChoice(text));
}

export function requestedSlot(slots: string[], zone: string, text: string, now: Date) {
  const command = requestedMeeting(text);
  if (!command) return null;
  const date = command[1]!;
  const relative = ["hoje", "amanha", "depois de amanha"].indexOf(date);
  const [day, month, year] = date.split("/");
  const time = command[2]!.padStart(2, "0") + ":" + (command[3] ?? command[4] ?? "00");
  const possible = slots.filter(slot => {
    if (timeInTz(slot, zone) !== time) return false;
    const local = dayIsoInTz(new Date(slot), zone);
    if (relative >= 0) return local === addDaysISO(todayInTz(now, zone), relative);
    return local === [year ?? local.slice(0, 4), month!.padStart(2, "0"), day!.padStart(2, "0")].join("-");
  });
  return possible.length === 1 ? possible[0] : null;
}
