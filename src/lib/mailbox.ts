import { z } from "zod";

export const emailAddress = z.email().max(254);
const host = z.string().trim().toLowerCase().max(253).regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)+$/, "Informe o domínio do servidor.");
const endpoint = z.object({ host, username: z.string().trim().min(1).max(254), password: z.string().min(1).max(1024) });
export const mailboxSettings = z.object({
  name: z.string().trim().min(1).max(100),
  email: emailAddress.transform(value => value.toLowerCase()),
  imap: endpoint.extend({ port: z.union([z.literal(993), z.literal(143)]) }),
  smtp: endpoint.extend({ port: z.union([z.literal(465), z.literal(587)]) }),
  signature: z.string().max(1000).default(""),
  historyDays: z.union([z.literal(7), z.literal(30), z.literal(90)]).default(30),
  grants: z.array(z.object({ memberId: z.string().max(100), canSend: z.boolean() })).max(100).default([]),
});
export type MailboxSettings = z.infer<typeof mailboxSettings>;
export const attachmentLimit = 4 * 1024 * 1024;
export const attachmentsSchema = z.array(z.object({
  name: z.string().min(1).max(240).regex(/^[^\r\n\u0000]+$/),
  data: z.base64().max(Math.ceil(attachmentLimit / 3) * 4),
})).max(10).refine(items => items.reduce((total, item) => total + item.data.length, 0) <= Math.ceil(attachmentLimit / 3) * 4, "Os anexos somados podem ter até 4 MB.");
export type MailAttachment = z.infer<typeof attachmentsSchema>[number];
const recipients = z.array(emailAddress).max(30).default([]);
export const composeMail = z.object({
  id: z.uuid(), mailbox: z.uuid(), reply: z.uuid().optional(), prospect: z.uuid().optional(),
  subject: z.string().trim().max(250).regex(/^[^\r\n\u0000]*$/),
  body: z.string().max(50000),
  to: recipients, cc: recipients, bcc: recipients,
  attachments: attachmentsSchema.optional(),
  mode: z.enum(["draft", "send"]),
  due: z.iso.datetime({ offset: true }).optional(),
}).refine(input => input.mode === "draft" || !!(input.to.length && input.subject && input.body.trim()), "Informe destinatário, assunto e mensagem.");
export type ComposeMail = z.infer<typeof composeMail>;
