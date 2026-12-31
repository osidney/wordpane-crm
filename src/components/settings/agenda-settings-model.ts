import type { GoogleVisibility } from "@/lib/agenda-connectors";
import type { MeetingNotices, MeetingNoticeOptions } from "@/lib/meeting-notices";
import type { WeekdayKey } from "@/lib/time/slots";
import type { CalendarSettings } from "@/server/agenda/settings";

export type { Interval } from "@/lib/time/slots";
export type { WeeklyHours } from "@/server/agenda/settings";
export type DayKey = WeekdayKey;

// A API omite campos de avisos e do funil quando o perfil não pode editá-los.
export type AgendaSettings = Omit<CalendarSettings, "meetingNotices" | "googleVisibility"> & {
  meetingNotices?: Partial<MeetingNotices>;
  googleVisibility: GoogleVisibility;
};

export const DAYS: { key: DayKey; label: string }[] = [
  { key: "mon", label: "Segunda-feira" },
  { key: "tue", label: "Terça-feira" },
  { key: "wed", label: "Quarta-feira" },
  { key: "thu", label: "Quinta-feira" },
  { key: "fri", label: "Sexta-feira" },
  { key: "sat", label: "Sábado" },
  { key: "sun", label: "Domingo" },
];

function changedFields<T extends object>(before: T, after: T): Partial<T> {
  return Object.fromEntries(Object.entries(after).filter(([key, value]) =>
    JSON.stringify(value) !== JSON.stringify(before[key as keyof T])
  )) as Partial<T>;
}

export function validRoomLink(raw: string | null) {
  const link = raw?.trim();
  if (!link) return true;
  if (!/^https?:\/\//i.test(link) || /\s/.test(link)) return false;
  try {
    const url = new URL(link);
    return !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** Envia só o que o operador editou, sem preencher preferências ocultas por permissão. */
export function agendaPatch(before: AgendaSettings, after: AgendaSettings, access: MeetingNoticeOptions | null): Partial<AgendaSettings> {
  if (!access) return {};
  const draft = changedFields(before, after);
  delete draft.meetingNotices;
  // Ao reativar um dia, a chave volta no fim do objeto, sem mudar a semana.
  if (draft.weeklyHours && DAYS.every(({ key }) =>
    JSON.stringify(before.weeklyHours[key] ?? []) === JSON.stringify(after.weeklyHours[key] ?? [])
  )) delete draft.weeklyHours;
  if (draft.reminderMinutes && draft.reminderMinutes.length === (before.reminderMinutes ?? []).length
      && draft.reminderMinutes.every(value => before.reminderMinutes?.includes(value))) delete draft.reminderMinutes;
  if (after.connector !== "google") delete draft.googleVisibility;
  if (after.connector !== "enlace-fijo") delete draft.meetingLink;
  if (draft.meetingLink !== undefined) {
    draft.meetingLink = draft.meetingLink?.trim() || null;
    if (draft.meetingLink === before.meetingLink) delete draft.meetingLink;
  }
  if (before.meetingNotices && after.meetingNotices) {
    const notices = changedFields(before.meetingNotices, after.meetingNotices);
    if (!access.stages) {
      delete notices.confirmedStage;
      delete notices.attendedStage;
    }
    if (Object.keys(notices).length) draft.meetingNotices = notices;
  }
  return draft;
}
