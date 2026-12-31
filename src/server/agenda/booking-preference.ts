import { addDaysISO, dayIsoInTz, timeInTz, todayInTz } from "@/lib/time/slots";
import { normalizeBookingTime, weekdays } from "./agent-booking";
import type { AvailableSlot } from "./availability";
import { aLoLargoDelDia } from "./spread";

export type BookingFilter = {
  day?: string;
  dayOfMonth?: number;
  weekday?: number;
  days?: "business" | "weekend";
  weekStart?: string;
  period?: "manha" | "tarde" | "noite";
  excludePeriod?: "manha" | "tarde" | "noite";
  time?: string;
  comparison?: "after" | "before" | "from";
};

function weekday(day: string) {
  return new Date(day + "T12:00Z").getUTCDay();
}

// Uma pergunta sobre o limite da lista equivale a pedir outras opções.
// Reconheça a frase inteira sem tratar "só consigo às 10" como uma recusa.
function bookingQuery(text: string) {
  return normalizeBookingTime(text)
    .replace(/\b(?:so|somente|apenas) (?:(?:tem|ha|teria|sao|seriam|existem) )?(?:es[st][ae]s?|isso)\b/g, "outras opcoes")
    .replace(/\b(?:algo )?alem des[st][ae]s\b/g, "outras opcoes")
    .replace(/\bnenhuma? des[st][ae]s(?: (?:horarios|opcoes|datas|vagas))?(?: (?:me )?(?:serve|funciona|da|atende|encaixa))?\b/g, "outras opcoes")
    .replace(/\bes[st][ae]s(?: (?:horarios|opcoes|datas))? nao (?:me )?(?:servem|funcionam|dao|atendem)\b/g, "outras opcoes")
    .replace(/(?:\b(?:nao )?(?:tem|teria|ha|existem) |^(?:(?:mostr[ae]|quero) )?)mais(?: algum(?:as?)?)?(?=[?!. ]*$)/, "outras opcoes");
}

const alternatives = /\b(outr[ao]s?|mais (?:algum(?:as?)? )?(?:horarios?|opcao|opcoes|datas?|vagas?|tarde|cedo)|alternativas?|(?:horarios?|opcoes|datas?) diferentes?)\b/;

// Só consultas curtas de agenda podem dispensar o modelo após uma oferta.
// Se houver outro assunto, a decisão segue pelo fluxo normal da IA.
export function isBookingFollowup(text: string) {
  const value = bookingQuery(text);
  if (value.length > 160) return false;
  const residue = value
    .replace(/\b(?:nao tem|nao teria|nao ha|mesmo|na parte|tem como|sao|seriam|ou outras opcoes)\b/g, "")
    .replace(/\b(?:qual|quais|eu|quero|queria|gostaria|tem|teria|teriam|ha|existe|existem|pode|ser|poderia|prefiro|voces?|me|mostrar|mostr[ae]|mandar|enviar|ver|livres?|disponivel|disponiveis|disponibilidade|horarios?|opcoes|opcao|vagas?|datas?|periodos?|outros?|outras?|mais|algum|algumas?|alternativas?|diferentes?|por favor)\b/g, "")
    .replace(/\b(?:domingo|segunda|terca|quarta|quinta|sexta|sabado|feira|durante|semana|dias?|uteis|meio|fim|final|esta|essa|nesta|nessa|proxima|seguinte|que vem|hoje|amanha|depois|manha|tarde|noite)\b/g, "")
    .replace(/\b(?:e|no|na|o|a|as|para|pra|em|de|da|das|do|um|uma|pela|cedo|apos|antes|partir|so|somente|apenas|consigo|posso|tenho|preferencia|mim)\b/g, "")
    .replace(/\d+h|[\s\d:?!.,/-]/g, "");
  return !residue && (alternatives.test(value) ||
    Object.keys(readFilter(value, new Date().toISOString().slice(0, 10))).length > 0);
}

// Filtros servem somente para consultar a agenda. Para reservar, chooseSlot
// exige uma escolha afirmativa e inequívoca entre os horários oferecidos.
function readFilter(value: string, today: string): BookingFilter {
  const filter: BookingFilter = {};
  const date = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/.exec(value);
  const dayNumber = /\bdia (0?[1-9]|[12]\d|3[01])\b/.exec(value);
  const relative = /\b(depois de amanha|amanha|hoje)\b/.exec(value);
  const named = /\b(domingo|segunda|terca|quarta|quinta|sexta|sabado)\b/.exec(value);
  const nextWeek = /\b(semana que vem|proxima semana|semana seguinte)\b/.test(value);
  if (date) {
    const md = date[2]!.padStart(2, "0") + "-" + date[1]!.padStart(2, "0");
    const year = date[3] ?? String(Number(today.slice(0, 4)) + Number(md < today.slice(5)));
    filter.day = year + "-" + md;
  } else if (dayNumber) {
    filter.dayOfMonth = Number(dayNumber[1]);
  } else if (relative) {
    filter.day = addDaysISO(today, ["hoje", "amanha", "depois de amanha"].indexOf(relative[1]!));
  } else {
    if (/\b(fim|final) de semana\b/.test(value)) filter.days = "weekend";
    else if (/\b(durante a semana|na semana(?! que vem| seguinte)|dias? uteis|dia util|dias? de semana|de segunda a sexta|no meio da semana)\b/.test(value))
      filter.days = "business";
    else if (named) filter.weekday = weekdays.indexOf(named[1]!);
    if (nextWeek || /\b(?:n?esta|n?essa) semana\b/.test(value))
      filter.weekStart = addDaysISO(today, (nextWeek ? 7 : 0) - (weekday(today) + 6) % 7);
  }
  const period = /\b(manha|tarde|noite)\b/.exec(value);
  if (period && !/\b(boa tarde|boa noite|mais tarde)\b/.test(value))
    filter.period = period[1] as BookingFilter["period"];
  const clock = /\b(?:(depois d[ae]s?|apos(?: as)?|antes d[ae]s?|a partir d[ae]s?) )?([01]?\d|2[0-3])(?:h([0-5]\d)?|:([0-5]\d))\b/.exec(value);
  if (clock) {
    if (clock[1]) filter.comparison = clock[1].startsWith("antes") ? "before" :
      clock[1].startsWith("a partir") ? "from" : "after";
    let hour = Number(clock[2]);
    if ((filter.period === "tarde" || filter.period === "noite") && hour < 12) hour += 12;
    filter.time = String(hour).padStart(2, "0") + ":" + (clock[3] ?? clock[4] ?? "00");
  }
  return filter;
}

export function selectBookingSlots(available: AvailableSlot[], options: {
  timezone: string; now: Date; limit: number; text: string;
  refreshFilter?: BookingFilter;
  previous?: { filter?: BookingFilter; slots?: string[]; seen?: string[]; earlier?: { slots: string[] } };
}) {
  const { timezone, now, limit, previous } = options;
  const value = bookingQuery(options.text);
  const more = !!previous && alternatives.test(value);
  const requested = options.refreshFilter
    ? { ...options.refreshFilter, time: options.refreshFilter.comparison ? options.refreshFilter.time : undefined }
    : readFilter(value, todayInTz(now, timezone));
  if (!requested.time && previous?.slots?.length && /\bmais (tarde|cedo)\b/.test(value)) {
    const times = previous.slots.map(start => timeInTz(start, timezone)).sort();
    requested.comparison = value.includes("mais tarde") ? "after" : "before";
    requested.time = requested.comparison === "after" ? times[0] : times.at(-1);
  }
  const old = previous?.filter;
  const anotherDay = /\boutr[oa]s? (?:dias?|datas?)\b/.test(value);
  const anotherPeriod = /\boutros? periodos?\b/.test(value);
  const daySpecified = requested.day || requested.dayOfMonth || requested.days || requested.weekStart || requested.weekday != null;
  const filter: BookingFilter = { ...requested };
  if (old && !daySpecified && (more || requested.time || requested.period)) {
    if (!anotherDay) {
      const { day, dayOfMonth, weekday, days, weekStart } = old;
      Object.assign(filter, { day, dayOfMonth, weekday, days, weekStart });
    }
    if (!requested.time && !requested.period) {
      if (anotherPeriod) filter.excludePeriod = old.period;
      else {
        filter.period = old.period;
        filter.excludePeriod = old.excludePeriod;
        if (old.comparison) {
          filter.time = old.time;
          filter.comparison = old.comparison;
        }
      }
    }
  }
  // Trocar o filtro não apaga a memória. Uma consulta explícita (ex.: "terça às 10?")
  // ainda pode verificar um horário já visto, sem que isso autorize uma reserva.
  const seen = new Set([...previous?.seen ?? [], ...previous?.earlier?.slots ?? [], ...previous?.slots ?? []]);
  const skipDays = anotherDay && !daySpecified
    ? new Set([...seen].map(s => dayIsoInTz(new Date(s), timezone))) : undefined;
  const groups = new Map<string, AvailableSlot[]>();
  const weekEnd = filter.weekStart && addDaysISO(filter.weekStart, 6);
  for (const slot of available) {
    if (more && seen.has(slot.startUtc)) continue;
    const day = dayIsoInTz(new Date(slot.startUtc), timezone);
    if (skipDays?.has(day)) continue;
    if (filter.day && day !== filter.day) continue;
    if (filter.dayOfMonth && Number(day.slice(-2)) !== filter.dayOfMonth) continue;
    if (filter.weekStart && weekEnd && (day < filter.weekStart || day > weekEnd)) continue;
    const dow = weekday(day);
    if (filter.weekday != null && dow !== filter.weekday) continue;
    if (filter.days && (filter.days === "weekend") !== (dow === 0 || dow === 6)) continue;
    if (filter.time || filter.period || filter.excludePeriod) {
      const time = timeInTz(slot.startUtc, timezone);
      if (filter.time && (filter.comparison === "before" ? time >= filter.time :
        filter.comparison === "after" ? time <= filter.time :
        filter.comparison === "from" ? time < filter.time : time !== filter.time)) continue;
      const period = time < "12:00" ? "manha" : time < "18:00" ? "tarde" : "noite";
      if (filter.period && period !== filter.period) continue;
      if (filter.excludePeriod === period) continue;
    }
    const group = groups.get(day) ?? [];
    group.push(slot);
    groups.set(day, group);
    if (groups.size === limit) break;
  }
  // Distribui entre dias antes de completar a lista com mais horários do mesmo dia.
  const days = [...groups.values()];
  const counts = days.map(() => 1);
  let remaining = limit - days.length;
  for (let round = 1; round < limit && remaining; round++) {
    for (const [index, day] of days.entries()) {
      if (remaining && day.length > round) { counts[index] = round + 1; remaining--; }
    }
  }
  const slots = days.flatMap((day, index) => aLoLargoDelDia(day, counts[index]!));
  const exhausted = more && !slots.length && available.every(s => seen.has(s.startUtc));
  return { slots, filter, seen: [...seen], more, exhausted };
}
