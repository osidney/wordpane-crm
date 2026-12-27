import { z } from "zod";
import { recurrenceOptions } from "@/lib/time/task-recurrence";
import { linkKinds, type DraftOrigin, type LinkKind } from "./model";

const id = z.string().max(500);
const ids = z.array(id);
const draftSchema = z.object({
  title: z.string().max(250),
  description: z.object({text:z.string(),html:z.string().nullable()}).nullable(),
  listId: id, assignee: id, people: ids, additional: ids,
  due: z.string(), reminder: z.string(), custom: z.boolean(),
  frequency: z.string().refine(value => ["","weekdays","custom"].includes(value) ||
    recurrenceOptions.some(option=>option.value === value)),
  interval: z.number(), leadDays: z.number(),
  weekdays: z.array(z.number().int().min(0).max(6)),
  planning: z.object({
    priority:z.literal([0,1,2,3]), pinned:z.boolean(), favorite:z.boolean(),
    tags:z.array(z.object({name:z.string(),color:z.string().regex(/^#[\da-f]{6}$/i)})),
    start:z.string(), estimateMinutes:z.number().nullable(), dependencyIds:ids,
    reminders:z.array(z.number()),
  }),
  links: z.array(z.object({kind:z.enum(Object.keys(linkKinds) as [LinkKind,...LinkKind[]]),id,label:z.string()})),
  fileCount:z.number().int().min(0).max(5),
  requestId:z.union([z.literal(""),z.uuid()]),
});
export type NewTaskDraft = z.infer<typeof draftSchema>;

export function newTaskKey(member: string, origin: DraftOrigin | null) {
  if (!member) return "";
  return "crm:task:new:v1:" + JSON.stringify([member,origin?.link.kind,origin?.link.id]);
}

export function clearNewTask(key: string) {
  try { if (key) sessionStorage.removeItem(key); } catch { /* armazenamento bloqueado */ }
}
export function loadNewTask(key: string): NewTaskDraft | null {
  if (!key) return null;
  try {
    const content = sessionStorage.getItem(key);
    if (!content) return null;
    return draftSchema.parse(JSON.parse(content));
  } catch {
    clearNewTask(key);
    return null;
  }
}
export function storeNewTask(key: string, data: NewTaskDraft) {
  if (!key) return false;
  try {
    // A lista permitida descarta arquivos, campos extras e URLs dos vínculos.
    sessionStorage.setItem(key, JSON.stringify(draftSchema.parse(data)));
    return true;
  } catch {
    return false;
  }
}
