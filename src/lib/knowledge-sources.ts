import { z } from "zod";
const key = { id: z.uuid(), revision: z.int().positive() };
const content = z.strictObject({
  connector: z.enum(["api","n8n","erp","woocommerce","sheets","drive"]).optional(),
  receipt: z.string().max(24000).optional(),
  name: z.string().trim().min(1).max(160),
  body: z.string().trim().min(1).max(30000),
  url: z
    .string()
    .trim()
    .max(1024)
    .refine((raw) => {
      if (!raw) return true;
      try {
        const u = new URL(raw);
        return (
          u.protocol === "https:" &&
          !u.port &&
          !u.username &&
          !u.password &&
          !u.hash &&
          !u.search &&
          /^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(u.hostname)
        );
      } catch {
        return false;
      }
    }),
  scope: z.enum(["company", "department", "agent"]),
  target: z.string().trim().max(180),
  frequency: z.union([z.literal(0), z.literal(1), z.literal(7), z.literal(30)]),
});
export const command = z
  .discriminatedUnion("op", [
    content.extend({ op: z.literal("add") }),
    content.extend({ ...key, op: z.literal("save") }),
    z.strictObject({
      ...key,
      op: z.enum(["check", "reject", "toggle", "delete"]),
    }),
  ])
  .refine(
    (v) =>
      !("url" in v) ||
      ((v.scope === "company" ? !v.target : !!v.target) &&
        (!v.connector || !v.url) &&
        (!v.receipt || !!v.connector) &&
        (v.op !== "add" || !v.connector || !!v.receipt) &&
        (!!v.connector || !!v.url || !v.frequency)),
  );
export type Command = z.infer<typeof command>;
export type Fields = z.infer<typeof content>;
export type Source = Fields & {
  id: string;
  revision: number;
  version: number;
  active: boolean;
  nextCheck: string | null;
  pending: string | null;
  history: { at: string; action: string; version: number }[];
};
export function diffText(old: string, next: string) {
  let from = 0,
    end = 0;
  while (from < old.length && old[from] === next[from]) from++;
  while (
    end < Math.min(old.length, next.length) - from &&
    old[old.length - end - 1] === next[next.length - end - 1]
  )
    end++;
  const change = (s: string) => ({
    before: s.slice(Math.max(0, from - 60), from),
    diff: s.slice(from, s.length - end),
    after: s.slice(s.length - end, s.length - end + 60),
  });
  return [change(old), change(next)];
}
