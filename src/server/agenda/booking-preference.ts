import { addDaysISO, dayIsoInTz, timeInTz, todayInTz } from "@/lib/time/slots";
import { normalizeBookingTime, weekdays } from "./agent-booking";
import type { AvailableSlot } from "./availability";
import { aLoLargoDelDia } from "./spread";

export type BookingFilter = {
  day?: string;
  dayOfMonth?: number;
  weekday?: number;
  days?: "business" | "weekend";
  excludedDays?: string[];
  weekStart?: string;
  period?: "manha" | "tarde" | "noite";
  excludePeriod?: "manha" | "tarde" | "noite";
  time?: string;
  comparison?: "after" | "before" | "from";
};

function weekday(day: string) {
  return new Date(day + "T12:00Z").getUTCDay();
}

function periodOf(time: string) {
  return time < "12:00" ? "manha" : time < "18:00" ? "tarde" : "noite";
}

// Uma pergunta sobre o limite da lista equivale a pedir outras opções.
// Reconheça a frase inteira sem tratar "só consigo às 10" como uma recusa.
function bookingQuery(text: string) {
  return normalizeBookingTime(text)
    .replace(/^(?:oi|ola|bom dia|boa tarde|boa noite)[,!. ]+/, "")
    .replace(/\b(?:por gentileza|pfv|por favor)\b/g, "")
    .replace(/\b(domingo|segunda|terca|quarta|quinta|sexta|sabado)s(?:-feiras)?\b/g, "$1")
    .replace(/\bdes[st]a semana\b/g, "essa semana")
    .replace(/\b(?:mais (?:para|pra) frente|depois des[st][ae]s|mais disponibilidade)\b/g, "proximos horarios")
    .replace(/^(?:e )?depois[?!]*$/, "proximos horarios")
    .replace(/\b(?:manda|mande|mostra|mostre|mostrar|mandar|enviar|envia|envie|ver) mais(?=[?!. ,]*$)/, "outras opcoes")
    .replace(/\b(?:nao tem mais nada|tem algo mais(?! (?:tarde|cedo))|nao tem nenhum outro)\b/g, "outras opcoes")
    .replace(/\b(?:mais|alguma? mais) (?=de manha|a tarde|a noite|pela manha|para |pra )/g, "mais opcoes ")
    .replace(/\b(?:so|somente|apenas) (?:(?:tem|ha|teria|sao|seriam|existem) )?(?:es[st][ae]s?|isso)\b/g, "outras opcoes")
    .replace(/\b(?:es[st][ae]s (?:sao )?)?(?:[oa]s )?unic[ao]s (?:horarios|opcoes|datas|vagas)\b/g, "outras opcoes")
    .replace(/\b(?:algo )?alem des[st][ae]s\b/g, "outras opcoes")
    .replace(/\bnenhuma? des[st][ae]s(?: (?:horarios|opcoes|datas|vagas))?(?: (?:me )?(?:serve|funciona|da|atende|encaixa))?\b/g, "outras opcoes")
    .replace(/\bes[st][ae]s?(?: (?:horarios?|opcoes|datas?))? nao (?:me )?(?:servem?|funcionam?|dao?|atendem?|consigo|posso)\b/g, "outras opcoes")
    .replace(/\bnao (?:posso|consigo) nes[st][ae]s?(?: (?:horarios?|datas?))?\b/g, "outras opcoes")
    .replace(/(?:\b(?:nao )?(?:tem|teria|ha|existem) |^(?:(?:mostr[ae]|quero) )?)mais(?: algum(?:as?)?)?(?=[?!. ,]*$)/, "outras opcoes")
    .replace(/\s+/g, " ").trim();
}

const alternatives = /\b(outr[ao]s?|mais (?:algum(?:as?)? )?(?:horarios?|opcao|opcoes|datas?|dias?|vagas?|turnos?|periodos?|tarde|cedo)|alternativas?|(?:horarios?|opcao|opcoes|datas?|dias?|vagas?|turnos?|periodos?) diferentes?)\b/;
const upcoming = /\b(?:proxim[ao]s?(?! semana)|seguintes?)\b/;
const anotherDate = /\b(?:(?:outr[oa]s?|proxim[oa]s?|mais) (?:dias?|datas?)|(?:dias?|datas?) (?:seguintes?|diferentes?))\b/;
const anotherPeriod = /\b(?:(?:outros?|proximos?) (?:periodos?|turnos?)|(?:periodos?|turnos?) (?:seguintes?|diferentes?))\b/;

function asksForOptions(value: string, filter: BookingFilter) {
  return alternatives.test(value) || upcoming.test(value) ||
    (!Object.keys(filter).length && /\b(?:horarios?|opcoes|datas|vagas|disponibilidade)\b/.test(value)
      && !/\blink\b/.test(value));
}

// Uma consulta mista, como “quais os próximos horários e os preços?”, deve ir
// para a IA. Aqui só aceitamos pedidos curtos inteiramente ligados à agenda.
const bookingWords = new Set([
  "qual quais eu quero queria gostaria tem teria teriam ha existe existem pode podem ser poderia poderiam",
  "prefiro voce voces vc vcs me mostrar mostra mostre mandar manda mande enviar envia envie passar passa passe",
  "ver consultar consegue conseguem ter livre livres disponivel disponiveis disponibilidade hora horas horario horarios",
  "opcoes opcao vaga vagas data datas periodo periodos turno turnos outro outros outra outras mais",
  "algum alguma algumas alguns alternativa alternativas diferente diferentes melhor todos todas",
  ...weekdays, "feira durante semana dia dias util uteis meio fim final esta essa nesta nessa nesse neste",
  "proximo proxima proximos proximas seguinte seguintes hoje amanha depois manha tarde noite",
  "e no nos na nas o os a as aos para pra em de da das do um uma pela cedo apos antes partir so",
  "somente apenas consigo posso tenho preferencia mim mesmo sao seria seriam algo",
].join(" ").split(" "));

function onlyBookingWords(value: string) {
  return value.replace(/\b(?:nao tem|nao teria|nao ha|na parte|tem como|ou outras opcoes|que vem)\b/g, "")
    .replace(/\d+h/g, " ").split(/[\s\d:?!.,/-]+/).every(word => !word || bookingWords.has(word));
}

// “Me manda o link?” só tem sentido depois de uma oferta de agendamento.
// Um link para entrar na reunião ou pagar exige outro fluxo.
export function isBookingLinkRequest(text: string) {
  const value = bookingQuery(text);
  if (value.length > 160 || !/\blink\b/.test(value)) return false;
  return onlyBookingWords(value
    .replace(/\b(?:agendar|marcar|reservar|agendamento d[ae]) (?:uma |a |minha )?(?:reuniao|consulta|conversa|call)\b/g, "")
    .replace(/\b(?:que eu (?:possa|escolha)|o que for melhor)\b/g, "")
    .replace(/\b(?:link|agenda|calendario|agendamento|agendar|marcar|reservar|escolher|selecionar|acessar|receber|compartilhar|compartilha|compartilhe|reenviar|reenvia|reenvie|pelo|por|sua|seu|minha|meu|mesma|online|novamente|novo)\b/g, ""));
}

export function isBookingFollowup(text: string) {
  const value = bookingQuery(text);
  if (value.length > 160) return false;
  if (/\blink\b/.test(value)) return isBookingLinkRequest(text);
  if (!onlyBookingWords(value)) return false;
  const filter = readFilter(value, new Date().toISOString().slice(0, 10));
  return Object.keys(filter).length > 0 || asksForOptions(value, filter);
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
  const { timezone, now, previous } = options;
  const value = bookingQuery(options.text);
  const limit = /\bproxim[oa] (?:horario|disponivel|vaga|opcao)\b/.test(value) ? 1 : options.limit;
  const requested = options.refreshFilter
    ? { ...options.refreshFilter, time: options.refreshFilter.comparison ? options.refreshFilter.time : undefined }
    : readFilter(value, todayInTz(now, timezone));
  const old = previous?.filter;
  const lastSlots = previous?.slots?.length ? previous.slots : previous?.earlier?.slots ?? [];
  const times = lastSlots.map(start => timeInTz(start, timezone)).sort();
  if (!requested.time && (times.length || old?.time) && /\bmais (tarde|cedo)\b/.test(value)) {
    requested.comparison = value.includes("mais tarde") ? "after" : "before";
    requested.time = (requested.comparison === "after" ? times.at(-1) : times[0]) ?? old?.time;
  }
  const anotherDay = anotherDate.test(value);
  const changePeriod = anotherPeriod.test(value);
  const daySpecified = requested.day || requested.dayOfMonth || requested.days || requested.weekStart || requested.weekday != null;
  const filter: BookingFilter = { ...requested };
  const more = !!previous && asksForOptions(value, requested);
  if (old && !daySpecified && (more || requested.time || requested.period)) {
    const { day, dayOfMonth, weekday, days, weekStart } = old;
    Object.assign(filter, { days, weekStart, excludedDays: old.excludedDays });
    if (!anotherDay) Object.assign(filter, { day, dayOfMonth, weekday });
  }
  if (more && !requested.time && !requested.period) {
    if (changePeriod) {
      const periods = new Set(times.map(periodOf));
      filter.excludePeriod = old?.period ?? (periods.size === 1 ? [...periods][0] : undefined);
    } else if (old) {
      filter.period = old.period;
      filter.excludePeriod = old.excludePeriod;
      if (old.comparison || /\bmesmo horario\b/.test(value)) {
        filter.time = old.time ?? (new Set(times).size === 1 ? times[0] : undefined);
        filter.comparison = old.comparison;
      }
    }
  }
  // Trocar o filtro não apaga a memória. Uma consulta explícita (ex.: "terça às 10?")
  // ainda pode verificar um horário já visto, sem que isso autorize uma reserva.
  const seen = new Set([...previous?.seen ?? [], ...previous?.earlier?.slots ?? [], ...previous?.slots ?? []]);
  if (anotherDay && !filter.day && !filter.dayOfMonth && filter.weekday == null) {
    filter.excludedDays = [...new Set([...seen].map(s => dayIsoInTz(new Date(s), timezone)))];
  }
  const nextDay = /\b(?:proxim[oa] (?:dia|data)|(?:dia|data) seguinte)\b/.test(value);
  const afterDay = nextDay && lastSlots.length ? dayIsoInTz(new Date(lastSlots.at(-1)!), timezone) : undefined;
  // Uma preferência ampla também deve revelar opções inéditas. Somente uma
  // consulta pontual (por exemplo "e terça às 10?") pode rever uma vaga.
  const skipSeen = more || (!!previous && (!requested.time || !!requested.comparison));
  const groups = new Map<string, AvailableSlot[]>();
  const weekEnd = filter.weekStart && addDaysISO(filter.weekStart, 6);
  for (const slot of available) {
    if (skipSeen && seen.has(slot.startUtc)) continue;
    const day = dayIsoInTz(new Date(slot.startUtc), timezone);
    if (filter.excludedDays?.includes(day) || (afterDay && day <= afterDay)) continue;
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
      const period = periodOf(time);
      if (filter.period && period !== filter.period) continue;
      if (filter.excludePeriod === period) continue;
    }
    if (nextDay && groups.size && !groups.has(day)) break;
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
  if (nextDay && slots.length) filter.day = dayIsoInTz(new Date(slots[0]!.startUtc), timezone);
  const exhausted = more && !slots.length && available.every(s => seen.has(s.startUtc));
  return { slots, filter, seen: [...seen], more, exhausted };
}
