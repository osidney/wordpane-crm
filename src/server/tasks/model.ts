import { z } from "zod";

export class TaskError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
const memberId = z.string().min(1).max(200);
const link = z
  .object({ kind: z.string().min(1).max(30), id: z.string().min(1).max(6000) })
  .strict();
export const richTextInput = z.string().max(120000).nullable().optional();
const recurrence = z.object({
  frequency: z.enum(["days", "months"]),
  interval: z.number().int().min(1).max(365),
  leadDays: z.number().int().min(0).max(365),
}).strict();
const validFrequency = (rule: z.infer<typeof recurrence>) => rule.frequency === "days" || [1, 2, 3, 6].includes(rule.interval);
const seriesUpdate = recurrence.extend({
  active: z.boolean(),
  copySettings: z.boolean(),
  revision: z.number().int().positive(),
}).refine(validFrequency);
const fields = z.object({
  listId: z.uuid().nullable(),
  title: z.string().trim().min(1).max(250),
  description: z.string().trim().max(16000),
  descriptionHtml: richTextInput,
  assigneeId: memberId,
  participantIds: z.array(memberId).max(100),
  coassigneeIds: z.array(memberId).max(100),
  dueAt: z.iso.datetime({ offset: true }).nullable(),
  reminderMinutes: z.number().int().min(0).max(525600).nullable(),
  links: z.array(link).max(30),
});
export const createInput = fields
  .partial()
  .required({ title: true })
  .extend({ requestId: z.uuid().optional(), parentId: z.uuid().optional(), recurrence: recurrence.refine(validFrequency).optional() })
  .strict();
export const patchInput = fields
  .partial()
  .extend({
    recurrence: recurrence.refine(validFrequency).optional(),
    seriesUpdate: seriesUpdate.optional(),
    status: z.enum(["open", "done"]).optional(),
    revision: z.number().int().positive(),
  })
  .strict();
export const deleteInput = patchInput.pick({ revision: true });
export type CreateInput = z.infer<typeof createInput>;
export type PatchInput = z.infer<typeof patchInput>;
export type TaskLink = z.infer<typeof link>;
export type TaskRow = {
  parentId: string | null;
  listId?: string | null;
  listName?: string | null;
  id: string;
  title: string;
  description: string;
  descriptionHtml?: string | null;
  creatorId: string | null;
  assigneeId: string | null;
  participantIds: string[];
  coassigneeIds: string[];
  seriesId: string | null;
  dueAt: string | null;
  reminderMinutes: number | null;
  links: TaskLink[];
  status: "open" | "done";
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  revision: number;
};
export const scopeSchema = z.enum(["mine", "shared", "delegated"]);
export type Scope = z.infer<typeof scopeSchema>;
