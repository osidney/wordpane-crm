import { z } from "zod";
import { taskCardAppearance } from "./task-card-appearance";
import { addDaysISO, zonedWallClockToUtc } from "@/lib/time/slots";
export const taskModes = z.enum([
  "list",
  "kanban",
  "timeline",
  "calendar",
  "matrix",
]);
const name = z.string().trim().min(1).max(80);
const section = z.object({
  id: z.uuid(),
  name,
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
});
const key = z.union([z.uuid(), z.literal("none"), z.literal("all")]);
export const advanced = z.object({
  member: z.string().max(200),
  priority: z.string().regex(/^[0-3]?$/),
  tag: z.string().max(100),
  flag: z.enum(["", "favorite", "pinned", "blocked", "recurring", "free"]),
  folder: z.string().max(80),
  sort: z.enum(["date", "priority", "name", "estimate", "created"]),
  group: z.enum(["date", "member", "list", "priority", "none"]),
});
export const prefs = z.object({
  appearance: taskCardAppearance.optional(),
  boards: z.record(
    key,
    z.object({
      mode: taskModes,
      sections: z.array(section).max(40),
      positions: z.record(z.uuid(), z.uuid()),
    }),
  ),
  folders: z.record(z.uuid(), name),
  saved: z
    .array(
      z.object({
        id: z.uuid(),
        name,
        criteria: advanced,
        query: z.string().max(200),
        listId: z.union([key, z.literal("")]),
        view: z.enum(["all", "today", "late", "done", "undated", "next"]),
        scope: z.enum(["mine", "shared", "delegated", "team"]),
        origin: z.string().max(35),
        span: z.union([z.literal(0), z.literal(7), z.literal(30)]),
      }),
    )
    .max(50),
});
export type Preferences = z.infer<typeof prefs>;
export type Advanced = z.infer<typeof advanced>;
export const defaults: Advanced = {
  member: "",
  priority: "",
  tag: "",
  flag: "",
  folder: "",
  sort: "date",
  group: "date",
};
export const emptyPrefs: Preferences = { boards: {}, folders: {}, saved: [] };
export const levels = ["Sem prioridade", "Baixa", "Média", "Alta"];
export function quickParse(text: string, today: string, timezone: string) {
  let day = "",
    clock = "",
    priority = 0,
    reminder: number | null = null;
  const title = text
    .replace(/\bprioridade\s+(alta|baixa|m[eé]dia)\b/iu, (_, p) => {
      priority =
        p.toLowerCase() === "alta" ? 3 : p.toLowerCase() === "baixa" ? 1 : 2;
      return "";
    })
    .replace(
      /\blembrar\s+(\d{1,4})\s*(minutos?|min|horas?|h)(?:\s+antes)?\b/i,
      (_, n, u) => {
        reminder = Number(n) * (u.toLowerCase()[0] === "h" ? 60 : 1);
        return "";
      },
    )
    .replace(/\b(depois de amanh[ãa]|amanh[ãa]|hoje)(?!\p{L})/iu, (_, d) => {
      day = addDaysISO(today, /hoje/i.test(d) ? 0 : /depois/i.test(d) ? 2 : 1);
      return "";
    })
    .replace(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/, (_, d, m, y) => {
      day =
        (y || today.slice(0, 4)) +
        "-" +
        m.padStart(2, "0") +
        "-" +
        d.padStart(2, "0");
      return "";
    })
    .replace(
      /(?:[àa]s\s+)?\b([01]?\d|2[0-3])(?:h([0-5]\d)?|:([0-5]\d))\b/i,
      (_, h, m, n) => {
        clock = h.padStart(2, "0") + ":" + (m || n || "00");
        return "";
      },
    )
    .replace(/\s*[,;]+\s*(?=[,;]|$)/g, " ")
    .replace(/[\s,;]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (clock && !day) day = today;
  if (day && !clock) clock = "09:00";
  if (
    day &&
    (!z.iso.date().safeParse(day).success ||
      !zonedWallClockToUtc(day, clock, timezone))
  )
    throw Error("Confira a data e o horário.");
  const contact = title
    .match(/(?:para (?:o |a )?|com (?:o |a )?|@)([\p{L}][\p{L}' -]*)/iu)?.[1]
    ?.trim();
  return { title, day, clock, priority, reminder, contact };
}
