import { z } from "zod";

export const NOTICE_MESSAGE_MAX = 180;
export const NOTICE_MESSAGE_ERROR = "Use uma mensagem de até 180 caracteres, em uma linha, sem links nem comandos.";
const messageSchema = z.string().max(NOTICE_MESSAGE_MAX, NOTICE_MESSAGE_ERROR)
  .refine(value => !/[\p{Cc}\p{Zl}\p{Zp}<>{}|]|\p{Bidi_Control}|[a-z][a-z\d+.-]*:\/\/|www\.|[\w-]+\.[a-z]{2,}\b/iu.test(value), NOTICE_MESSAGE_ERROR)
  .transform(value => value.trim());
const stage = z.string().max(160).regex(/^[\w:.-]*$/, "Etapa de funil inválida.");

const fields = z.strictObject({
  chat: z.boolean(),
  buttons: z.boolean(),
  email: z.boolean(),
  askEmail: z.boolean(),
  ics: z.boolean(),
  notifyTeam: z.boolean(),
  changes: z.boolean(),
  reminderChat: z.boolean(),
  reminderEmail: z.boolean(),
  message: messageSchema,
  confirmedStage: stage,
  attendedStage: stage,
});

export type MeetingNotices = z.infer<typeof fields>;
export const DEFAULT_MEETING_NOTICES: MeetingNotices = {
  chat: true, buttons: true, email: true, askEmail: false, ics: true,
  notifyTeam: true, changes: true, reminderChat: true, reminderEmail: false,
  message: "", confirmedStage: "", attendedStage: "",
};

export const meetingNoticesPatchSchema = fields.partial();
export const meetingNoticesSchema = meetingNoticesPatchSchema
  .transform(value => ({ ...DEFAULT_MEETING_NOTICES, ...value }));

/** Read older records without losing explicit opt-outs to an unrelated malformed field. */
export function normalizeMeetingNotices(value: unknown): MeetingNotices {
  const result = meetingNoticesSchema.safeParse(value);
  if (result.success) return result.data;
  const normalized = { ...DEFAULT_MEETING_NOTICES };
  if (value && typeof value === "object") {
    for (const [key, schema] of Object.entries(fields.shape)) {
      const field = schema.safeParse((value as Record<string, unknown>)[key]);
      if (field.success) Object.assign(normalized, { [key]: field.data });
    }
  }
  return normalized;
}

export type NoticeStage = {
  id: string;
  name: string;
  position: number;
  funnelId: string;
  funnelName: string;
};

export type MeetingNoticeOptions = {
  smtpEnabled: boolean;
  canConfigureSmtp: boolean;
  stages: NoticeStage[] | null;
};

export function isLaterStage(candidate: NoticeStage, confirmed?: NoticeStage): boolean {
  return !confirmed || (candidate.funnelId === confirmed.funnelId && candidate.position > confirmed.position);
}
