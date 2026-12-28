import type { TaskRecurrence } from "@/lib/time/task-recurrence";
import { dayIsoInTz } from "@/lib/time/slots";

export const linkKinds = {
  conversation: "Conversa",
  message: "Mensagem",
  emailThread: "Conversa de e-mail",
  nativeMail: "E-mail da caixa",
  emailMessage: "Mensagem de e-mail",
  contact: "Contato",
  lead: "Negociação",
  project: "Projeto",
  projectMilestone: "Etapa de projeto",
  booking: "Reunião",
  charge: "Cobrança",
  campaign: "Campanha",
  prospect: "Empresa prospectada",
};
export type LinkKind = keyof typeof linkKinds;
export type TaskLink = { kind: LinkKind; id: string };
export type ResolvedLink = TaskLink & {
  label: string;
  href: string;
  externalUrl?: string | null;
};
export type TaskList = { id: string; name: string };
export type Task = {
  priority?: 0|1|2|3;
  pinned?: boolean;
  favorite?: boolean;
  tags?: {name:string;color:string}[];
  startAt?: string|null;
  estimateMinutes?: number|null;
  dependencyIds?: string[];
  reminders?: number[];
  blocked?: boolean;
  spentSeconds?: number;
  timerStartedAt?: string|null;
  timerLimit?: number|null;
  attachmentCount?: number;
  commentCount?: number;
  parentId?: string | null;
  parentTitle?: string | null;
  listId?: string | null;
  listName?: string | null;
  dealNames?: string | null;
  id: string;
  title: string;
  description: string;
  descriptionHtml?: string | null;
  assigneeId: string | null;
  creatorId: string | null;
  participantIds: string[];
  coassigneeIds?: string[];
  seriesId?: string | null;
  links: TaskLink[];
  dueAt: string | null;
  reminderMinutes: number | null;
  status: "open" | "done";
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  revision: number;
};
export type TaskDetail = {
  events?: {changes:string[];authorId:string|null;at:string}[];
  parent?: {id: string; title: string; canManage: boolean} | null;
  task: Task;
  recurrence?: TaskRecurrence & { nextCreate: string; active: boolean; revision: number; canManage: boolean } | null;
  resolvedLinks: ResolvedLink[];
  hasOlderComments: boolean;
  comments: {
    mentionedIds: string[];
    id: string;
    authorId: string | null;
    body: string;
    bodyHtml?: string | null;
    createdAt: string;
  }[];
  attachments: {
    id: string;
    commentId?: string | null;
    name: string;
    mime: string;
    size: number;
    uploadedBy: string | null;
    canRemove: boolean;
    createdAt: string;
    url: string;
  }[];
};
export function taskAssignees(task: Task): string[] {
  return [...(task.assigneeId ? [task.assigneeId] : []), ...(task.coassigneeIds ?? [])];
}
export const commitmentNames = {
  followup: "Follow-up",
  action: "Ação do funil",
  booking: "Reunião",
  charge: "Cobrança",
  scheduled: "Mensagem agendada",
  prospect: "Prospecção",
  return: "Retorno",
};
export type Commitment = {
  id: string;
  kind: keyof typeof commitmentNames;
  title: string;
  detail: string;
  dueAt: string;
  day: string;
  allDay: boolean;
  href: string;
  externalUrl?: string | null;
};
export type Scope = "mine" | "shared" | "delegated";
export type DraftOrigin = { link: TaskLink; title: string; description?: string };
export function sameLink(a: TaskLink, b: TaskLink) {
  return a.id === b.id && a.kind === b.kind;
}
export function time(iso: string, tz: string) {
  return new Date(iso).toLocaleTimeString("pt-BR", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}
export function dateTime(iso: string, tz: string) {
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: tz,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}
export function localInput(iso: string | null, tz: string) {
  return iso ? dayIsoInTz(new Date(iso), tz) + "T" + time(iso, tz) : "";
}
export class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function request<T>(
  url: string,
  method = "GET",
  data?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const multipart = data instanceof FormData;
  const res = await fetch(url, {
    method,
    cache: "no-store",
    signal,
    headers:
      data !== undefined && !multipart
        ? { "Content-Type": "application/json" }
        : undefined,
    body:
      data === undefined ? undefined : multipart ? data : JSON.stringify(data),
  });
  const result = await res.json().catch(() => null);
  if (!res.ok)
    throw new RequestError(
      res.status,
      result?.error?.message ||
        (typeof result?.error === "string"
          ? result.error
          : "Não foi possível concluir. Tente novamente."),
    );
  return result;
}
