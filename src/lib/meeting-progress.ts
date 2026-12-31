export type MeetingStatus = "agendada" | "realizada" | "no_show" | "cancelada";

export type MeetingSummary = {
  id: string;
  status: MeetingStatus;
  confirmed: boolean;
  title: string;
  start: number;
  end: number;
  timezone: string;
  day: string;
};

export type MeetingHistory = MeetingSummary & {
  writable: boolean;
  notices: {
    kind: string;
    channel: string;
    status: string;
    guidance?: string;
    minutes: number | null;
    updated: number | null;
    start: number;
  }[];
};

export function meetingHref(id: string, day: string) {
  return "/agenda?" + new URLSearchParams({ vista: "dia", tipo: "meet", data: day, reuniao: id });
}

export function meetingProgress(meeting: Pick<MeetingSummary, "status" | "confirmed" | "start" | "end">, now: number) {
  if (meeting.status === "cancelada") return "Cancelada";
  if (meeting.status === "realizada") return "Realizada";
  if (meeting.status === "no_show") return "Não compareceu";
  if (meeting.end <= now) return "Desfecho pendente";
  if (meeting.start <= now) return "No horário da reunião";
  return meeting.confirmed ? "Presença confirmada" : "Aguardando confirmação";
}

export function meetingTime(instant: number, timezone: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: timezone,
  }).format(instant);
}
