import { z } from "zod";
export const entities = {
  lead: "da negociação",
  conversation: "da conversa",
  prospect: "da empresa",
  task: "da tarefa",
  project: "do projeto",
} as const;
export type RecordKind = keyof typeof entities;
const kind = z.enum(["lead", "conversation", "prospect", "task", "project"]);
const id = z
  .string()
  .trim()
  .min(1)
  .max(160)
  .refine((v) => !v.includes("\0"));
function valid(kind: RecordKind, key: string) {
  return (
    kind === "lead" ||
    kind === "conversation" ||
    z.uuid().safeParse(key).success
  );
}
export const recordRequest = z
  .object({ kind, ids: z.array(id).min(1).max(100), detail: z.boolean() })
  .refine(
    (q) =>
      (!q.detail || q.ids.length === 1) &&
      q.ids.every((key) => valid(q.kind, key)),
  );
export const recordMutation = z
  .strictObject({ kind, id, labelId: z.uuid(), add: z.boolean() })
  .refine((q) => valid(q.kind, q.id));
