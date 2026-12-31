import { z } from "zod";
import { addDaysISO, dayIsoInTz, timeInTz, todayInTz } from "@/lib/time/slots";
import type { CalendarSettings } from "./settings";

const limits = z.object({
  bookingConnector: z.enum(["google", "enlace-fijo"]).optional(),
  bookingStage: z.string().max(160).optional(),
  hostName: z.string().max(200).optional(),
  hostMemberId: z.string().max(160).optional(),
  bookingCancel: z.boolean().optional(),
  bookingReschedule: z.boolean().optional(),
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

export const weekdays = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];

// Uma hora sem sufixo só faz sentido em contexto. "2" sozinho continua sendo a opção 2.
export function normalizeBookingTime(text: string) {
  return normalizeChoice(text).replace(/,? por favor$/, "")
    .replace(/(\d) horas?\b/g, "$1h")
    .replace(/\b(as|das|apos|antes de|depois de|a partir de) ([01]?\d|2[0-3])(?=$|[? ])/g, "$1 $2h")
    .replace(/\b(0?[1-9]|1[0-2])(h(?:[0-5]\d)?|:[0-5]\d) da (manha|tarde|noite)\b/g,
      (original, hour: string, minutes: string, period: string) => {
        const n = Number(hour);
        if ((period === "manha" && n === 12) || (period === "noite" && n < 6) ||
            (period === "tarde" && n > 6 && n < 12)) return original;
        return String(period === "manha" || n === 12 ? n : n + 12) + minutes;
      });
}

// Um "sim" isolado também pode responder à
// pergunta sobre preferências que acompanha a lista de horários.
export function slotReference(text: string): "accept" | "question" | null {
  const normalized = normalizeChoice(text);
  const value = normalized.replace(/\?+$/, "").trim()
    .replace(/,? (?:por favor|pfv)$/, "")
    .replace(/^sim,? /, "")
    .replace(/\bmsm\b/g, "mesmo");
  const matches =
    /^(?:fechado|pode (?:marcar|agendar|reservar|confirmar)(?: (?:pra|para) mim)?|(?:marca|marque|agenda|agende) (?:pra|para) mim)$/.test(value) ||
    /^(?:es[st]e(?: horario)? (?:mesmo|(?:ta|esta) (?:otimo|perfeito)|serve(?: pra mim)?)|es[st]a(?: opcao)? mesm[oa])$/.test(value) ||
    /^(?:pode ser|pode (?:marcar|agendar|confirmar)|confirmo|quero|escolho|marca|marque|agenda|agende) (?:n?es[st]e(?: horario)?(?: mesmo)?|es[st]a opcao(?: mesm[ao])?)$/.test(value);
  return !matches ? null : normalized.includes("?") ? "question" : "accept";
}

// Só aceitar uma escolha inequívoca dentro da oferta. Nunca deduzir por substring.
export function chooseSlot(slots: string[], zone: string, text: string, now = new Date(), earlier: string[] = []) {
  const reference = slotReference(text);
  if (reference) return reference === "accept" && slots.length === 1 ? slots[0]! : null;
  const value = normalizeBookingTime(text)
    .replace(/^(?:por favor|pfv),? /, "")
    .replace(/^(?:pode ser|quero|prefiro|confirmo|escolho|pode (?:marcar|agendar|reservar)|marca|marque|agenda|agende|reserve)(?: (?:para|pra) mim)?,? /, "")
    .replace(/^(?:para |pra )(?=.+ (?:as )?\d)/, "")
    .replace(/^(?:a|o|na|no) /, "")
    .replace(/^dia (?=\d{1,2}\/)/, "");
  const ordinal = /^(?:opcao |horario )?([1-5]|primeir[oa]|segund[oa]|terceir[oa]|quart[oa]|quint[oa])(?: horario| opcao)?$/.exec(value);
  if (ordinal) {
    if (/^(segunda|quarta|quinta)$/.test(value)) return null;
    const index = Number(ordinal[1]) || ["primeir","segund","terceir","quart","quint"].indexOf(ordinal[1]!.slice(0,-1)) + 1;
    return slots[index - 1] ?? null;
  }
  const match = /^(?:(?:(segunda|terca|quarta|quinta|sexta|sabado|domingo)(?:[- ]feira)?|(hoje|amanha|depois de amanha)|(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?|dia (0?[1-9]|[12]\d|3[01])),? )?(?:as )?([01]?\d|2[0-3])(?:h([0-5]\d)?|:([0-5]\d))$/.exec(value);
  if (!match) return null;
  const [, weekday, relative, dd, mm, year, dayNumber, hour, minute, clockMinute] = match;
  const time = hour!.padStart(2, "0") + ":" + (minute ?? clockMinute ?? "00");
  // Uma referência a outro grupo de opções exige um dia explícito.
  const candidates = weekday || relative || dd || dayNumber ? [...new Set([...slots, ...earlier])] : slots;
  const matches = candidates.filter(s => {
    if (timeInTz(s, zone) !== time) return false;
    const day = dayIsoInTz(new Date(s), zone);
    if (dayNumber) return day.slice(-2) === dayNumber.padStart(2, "0");
    if (relative) return day === addDaysISO(todayInTz(now, zone), ["hoje","amanha","depois de amanha"].indexOf(relative));
    if (dd && mm) return day === [year ?? day.slice(0, 4), mm.padStart(2, "0"), dd.padStart(2, "0")].join("-");
    return !weekday || weekdays[new Date(day+"T12:00Z").getUTCDay()] === weekday;
  });
  return matches.length === 1 ? matches[0]! : null;
}

// Only an affirmative, single booking command. Never infer consent from a
// question, an ordinal, a model-generated date or an example in history.
export function requestedMeeting(text: string) {
  return /^(?:(?:oi|ola|por favor),? )?(?:(?:eu )?(?:quero|gostaria de|pode|vamos) )?(?:agende|marque|agendar|marcar|reserve|reservar)(?: (?:uma |a )?(?:reuniao|conversa|call|consulta|horario))?(?: (?:para|pra|no dia|dia))? (hoje|amanha|depois de amanha|\d{1,2}\/\d{1,2}(?:\/\d{4})?)(?:,)? (?:as )?([01]?\d|2[0-3])(?:h([0-5]\d)?|:([0-5]\d))$/.exec(normalizeBookingTime(text));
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
