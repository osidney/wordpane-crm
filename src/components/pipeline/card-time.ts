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

export function cardActivity(iso: string, now: number) {
  const minutes = Math.floor((now - Date.parse(iso)) / 60000);
  if (minutes < 1) return "agora";
  if (minutes < 60) return "há " + minutes + " min";
  if (new Date(iso).toDateString() === new Date(now).toDateString())
    return "há " + Math.floor(minutes / 60) + " h";
  return cardDeadline(iso, now).toLowerCase();
}
