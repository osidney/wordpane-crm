import { addDaysISO, dayIsoInTz, eachDateInRange, timeInTz } from "@/lib/time/slots";
import type { AvailableSlot } from "./availability";
import { publicBookingStyles } from "./public-booking-style";

const escape = (value: string) =>
  value.replace(/[&<>"']/g, (char) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!,
  );
const dateAtNoon = (day: string) => new Date(day + "T12:00:00Z");
const calendarDate = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("pt-BR", { ...options, timeZone: "UTC" });
const longDate = calendarDate({ dateStyle: "full" });
const weekRange = calendarDate({ day: "numeric", month: "long", year: "numeric" });
const weekday = calendarDate({ weekday: "short" });
const monday = (day: string) => addDaysISO(day, -((dateAtNoon(day).getUTCDay() + 6) % 7));

type BookingPage = { title: string; company?: string };
type BookingCalendar = BookingPage & {
  timezone: string;
  today: string;
  lastDay: string;
  duration: number;
  slots: AvailableSlot[];
  query: URLSearchParams;
  error?: { message: string; status: number };
};

function document({ title, company }: BookingPage, body: string, status = 200) {
  return new Response(`<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(title)}</title><style>${publicBookingStyles}</style></head>
<body><main class="layout">
<header class="hero">${company ? `<p class="company">${escape(company)}</p>` : ""}<h1>${escape(title)}</h1></header>
${body}</main></body></html>`, {
    status,
    headers: {
      "Content-Type": "text/html;charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "strict-origin",
      "X-Robots-Tag": "noindex, nofollow",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'",
    },
  });
}

function location(week: string, day?: string, slot?: string) {
  const query = new URLSearchParams({ week });
  if (day) query.set("day", day);
  if (slot) query.set("slot", slot);
  return escape("?" + query.toString() + (slot ? "#confirmar" : "#agenda"));
}

export function renderPublicBooking(calendar: BookingCalendar) {
  const { today, lastDay, slots, query, timezone } = calendar;
  const firstWeek = monday(today);
  const lastWeek = monday(lastDay);
  const byDay = new Map<string, AvailableSlot[]>();
  for (const slot of slots) {
    const day = dayIsoInTz(new Date(slot.startUtc), timezone);
    const entries = byDay.get(day) ?? [];
    entries.push(slot);
    byDay.set(day, entries);
  }
  const requestedWeek = query.get("week");
  const weeks = eachDateInRange(firstWeek, lastWeek).filter((day) => monday(day) === day);
  const week = requestedWeek && weeks.includes(requestedWeek)
    ? requestedWeek
    : monday(byDay.keys().next().value ?? today);
  const end = addDaysISO(week, 6);
  const days = eachDateInRange(week, end).filter((day) => byDay.has(day));
  const requestedDay = query.get("day");
  const selectedDay = requestedDay && days.includes(requestedDay) ? requestedDay : days[0];
  const dayLabel = selectedDay ? longDate.format(dateAtNoon(selectedDay)) : "";
  const available = selectedDay ? byDay.get(selectedDay) ?? [] : [];
  const requestedSlot = query.get("slot");
  const selectedSlot = calendar.error
    ? undefined
    : available.find((slot) => slot.startUtc === requestedSlot);
  const alert = calendar.error?.message ??
    (requestedSlot && !selectedSlot ? "Esse horário não está mais disponível. Escolha outro para continuar." : "");
  const nav = (label: string, symbol: string, target: string, allowed: boolean) =>
    allowed
      ? `<a class="arrow" href="${location(target)}" aria-label="${label}">${symbol}</a>`
      : `<span class="arrow" aria-hidden="true">${symbol}</span>`;
  const dayHeader = (day: string) =>
    `<a class="day" href="${location(week, day)}" aria-label="${escape(longDate.format(dateAtNoon(day)))}"${day === selectedDay ? ' aria-current="date"' : ""}>
      <span>${weekday.format(dateAtNoon(day)).replace(".", "")}</span><strong>${Number(day.slice(-2))}</strong>
    </a>`;
  const periods = new Map<string, { time: string; slot: AvailableSlot }[]>();
  for (const slot of available) {
    const time = timeInTz(slot.startUtc, timezone);
    const hour = Number(time.slice(0, 2));
    const period = hour < 6 ? "Madrugada" : hour < 12 ? "Manhã" : hour < 18 ? "Tarde" : "Noite";
    const entries = periods.get(period) ?? [];
    entries.push({ time, slot });
    periods.set(period, entries);
  }
  const times = Array.from(periods, ([period, entries]) =>
    `<div class="period"><h4>${period}</h4><div class="times">
      ${entries.map(({ time, slot }) =>
        `<a class="slot" href="${location(week, selectedDay, slot.startUtc)}" aria-label="${escape(dayLabel + " às " + time)}"${slot === selectedSlot ? ' aria-current="true"' : ""}>${time}</a>`,
      ).join("")}
    </div></div>`,
  ).join("");
  const selection = selectedSlot
    ? `<section id="confirmar" class="card confirmation" aria-labelledby="confirmation-title">
      <div><h2 id="confirmation-title">Confirme seu horário</h2>
      <p><strong>${escape(dayLabel)}</strong> · ${timeInTz(selectedSlot.startUtc, timezone)}–${timeInTz(selectedSlot.endUtc, timezone)}</p></div>
      <form method="post"><input type="hidden" name="slot" value="${escape(selectedSlot.startUtc)}"><button class="primary">Reservar horário</button></form>
    </section>` : "";
  return document(calendar, `
    <section id="agenda" class="card calendar" aria-labelledby="calendar-title">
      <div class="calendar-top">
        <div><h2 id="calendar-title">Escolha seu horário</h2><p>${calendar.duration} min · ${escape(timezone)}</p></div>
        <nav class="week-nav" aria-label="Navegação por semana">
          ${nav("Semana anterior", "‹", addDaysISO(week, -7), week > firstWeek)}
          <strong>${escape(weekRange.formatRange(dateAtNoon(week), dateAtNoon(end)))}</strong>
          ${nav("Próxima semana", "›", addDaysISO(week, 7), week < lastWeek)}
        </nav>
      </div>
      ${alert ? `<p class="notice" role="alert">${escape(alert)}</p>` : ""}
      ${days.length
        ? `<nav class="days" aria-label="Dias com horários disponíveis">${days.map(dayHeader).join("")}</nav>
          <section class="slots" aria-labelledby="available-date">
            <h3 id="available-date">${escape(dayLabel)}</h3>
            <div class="periods">${times}</div>
          </section>`
        : `<p class="empty">${slots.length
            ? "Nenhum horário livre nesta semana. Navegue para outra semana."
            : "Nenhum horário disponível no momento. Fale com a equipe para combinar outro horário."}</p>`}
    </section>
    ${selection}`, calendar.error?.status);
}

export function renderBookingStatus(page: BookingPage, booking?: {
  status: string; startsAt: Date; timezone: string; meetingLink: string | null;
}) {
  if (!booking) return document(page, '<section class="card state"><h2>Link indisponível</h2><p>Peça um novo link de agendamento à equipe.</p></section>', 410);
  if (booking.status === "cancelada") {
    return document(page, '<section class="card state"><h2>Reunião cancelada</h2><p>Fale com a equipe para combinar um novo horário.</p></section>');
  }
  const date = new Intl.DateTimeFormat("pt-BR", {
    timeZone: booking.timezone, dateStyle: "full", timeStyle: "short",
  }).format(booking.startsAt);
  return document(page, `<section class="card state">
    <div class="check" aria-hidden="true">✓</div><h2>Reunião confirmada</h2>
    <p><strong>${escape(date)}</strong> · ${escape(booking.timezone)}</p>
    ${booking.meetingLink?.startsWith("https://")
      ? `<a class="primary" href="${escape(booking.meetingLink)}" rel="noreferrer">Entrar na reunião</a>`
      : "<p>O link da reunião aparecerá nesta página quando estiver disponível.</p>"}
  </section>`);
}
