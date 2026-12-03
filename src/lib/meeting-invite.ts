export function meetingInvitation(title: string, host: string, start: Date, timezone: string, minutes: number) {
  const date = new Intl.DateTimeFormat("pt-BR", { timeZone: timezone, dateStyle: "full" }).format(start);
  const time = new Intl.DateTimeFormat("pt-BR", { timeZone: timezone, hour: "2-digit", minute: "2-digit", timeZoneName: "short" }).format(start);
  return [`Convite para reunião: ${title}`, `Data: ${date}`, `Horário: ${time} · ${minutes} min`, `Com: ${host}`].join("\n");
}
