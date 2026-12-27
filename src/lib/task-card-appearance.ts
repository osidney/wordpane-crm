import { z } from "zod";
import { colors, hexPattern } from "./contact-labels";

export const taskCardAppearance = z.strictObject({
  style: z.enum(["default", "stripe", "tint"]),
  source: z.enum(["priority", "tag", "list"]),
  listColors: z.record(z.uuid(), z.string().regex(hexPattern)).optional(),
});

export type TaskCardAppearance = z.infer<typeof taskCardAppearance>;
export const defaultAppearance: TaskCardAppearance = {
  style: "default",
  source: "priority",
};

const priorityColors = [undefined, "#4484e5", "#e6951c", "#e34f51"];

export function taskListColor(id: string, appearance: TaskCardAppearance): string {
  const selected = appearance.listColors?.[id];
  if (selected && hexPattern.test(selected)) return selected;

  // A cor automática acompanha o ID mesmo ao renomear ou reordenar a lista.
  let index = 0;
  for (const char of id) index = (index * 31 + char.charCodeAt(0)) >>> 0;
  return colors[index % colors.length]!;
}

export function taskCardColor(
  task: { priority?: number; tags?: readonly { color: string }[]; listId?: string | null },
  appearance: TaskCardAppearance,
): string | undefined {
  if (appearance.style === "default") return undefined;
  switch (appearance.source) {
    case "priority":
      return priorityColors[task.priority ?? 0];
    case "tag":
      return task.tags?.find((tag) => hexPattern.test(tag.color))?.color;
    case "list":
      return task.listId ? taskListColor(task.listId, appearance) : undefined;
  }
}
