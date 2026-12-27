const dayMonth = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "short" });

export function cardDeadline(iso: string, now: number) {
  const date = new Date(iso);
  const today = new Date(now);
  const adjacent = new Date(now);
  const offset = date.getTime() < now ? -1 : 1;
  adjacent.setDate(today.getDate() + offset);
  const day = date.toDateString() === today.toDateString() ? "Hoje"
    : date.toDateString() === adjacent.toDateString() ? (offset < 0 ? "Ontem" : "Amanhã")
    : date.getFullYear() === today.getFullYear() ? dayMonth.format(date)
    : date.toLocaleDateString("pt-BR");
  const minutes = date.getMinutes();
  return day + ", " + date.getHours() + "h" + (minutes ? String(minutes).padStart(2, "0") : "");
}

const shortDate = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" });
const fullDate = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
const hourMinute = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });

export function cardActivity(iso: string, now: number) {
  const minutes = Math.floor((now - Date.parse(iso)) / 60000);
  if (minutes < 1) return "agora";
  if (minutes < 60) return "há " + minutes + " min";
  const date = new Date(iso);
  const today = new Date(now);
  if (date.toDateString() === today.toDateString())
    return "há " + Math.floor(minutes / 60) + " h";
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString())
    return cardDeadline(iso, now).toLowerCase();
  const format = date.getFullYear() === today.getFullYear() ? shortDate : fullDate;
  return format.format(date) + " " + hourMinute.format(date);
}
