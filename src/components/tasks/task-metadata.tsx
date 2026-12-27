import type { useRecordLinks } from "@/components/record-labels";
import { labelColor } from "@/lib/contact-labels";
import { taskCardColor, type TaskCardAppearance } from "@/lib/task-card-appearance";
import { levels, type BoardSection } from "@/lib/task-workspace";
import { Folder, X } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import type { Task } from "./model";
import s from "./tasks.module.css";

export type TaskRecords = ReturnType<typeof useRecordLinks>;

export function taskCardStyle(
  task: Task | undefined,
  appearance: TaskCardAppearance,
  records: TaskRecords,
): CSSProperties | undefined {
  if (!task || appearance.style === "default") return;
  let color = taskCardColor(task, appearance);
  // Mesma ordem dos indicadores abaixo: etiquetas da tarefa, depois da Central.
  if (!color && appearance.source === "tag") {
    const assigned = records?.links.get(task.id);
    const label = assigned?.length && records?.data.labels.find((item) => assigned.includes(item.id));
    if (label) color = labelColor(label);
  }
  return color ? { "--task-highlight": color } as CSSProperties : undefined;
}

export function TaskPriority({ level }: { level: Task["priority"] }) {
  if (!level) return null;
  const label = levels[level]!;
  return (
    <span className={s.priority} data-priority={level} title={"Prioridade " + label.toLowerCase()}>
      <span className="sr-only">Prioridade </span>{label}
    </span>
  );
}

export function TaskMetadata({
  listName,
  section,
  tags,
  recordLabels,
  detail,
  children,
}: {
  listName?: Task["listName"];
  section?: BoardSection;
  tags?: Task["tags"];
  recordLabels?: ReactNode;
  detail?: string;
  children?: ReactNode;
}) {
  return (
    <small className={s.rowMeta}>
      {listName && (
        <span className={s.listTag}>
          <Folder size={12} aria-hidden />
          {listName}
        </span>
      )}
      {section?.id && (
        <span className={s.sectionTag} title={"Seção do Kanban · " + section.name}>
          <span aria-hidden style={{ backgroundColor: section.color }} />
          <span className="sr-only">Seção do Kanban </span>
          {section.name}
        </span>
      )}
      {tags?.map((tag) => (
        <TaskTag key={tag.name} tag={tag} />
      ))}
      {recordLabels}
      {detail && <span>{detail}</span>}
      {children}
    </small>
  );
}

export function TaskTag({
  tag,
  onRemove,
}: {
  tag: NonNullable<Task["tags"]>[number];
  onRemove?: () => void;
}) {
  const props = {
    className: s.taskTag,
    style: { "--task-tag-color": tag.color } as CSSProperties,
  };
  return onRemove ? (
    <button
      {...props}
      type="button"
      aria-label={"Remover etiqueta " + tag.name}
      onClick={onRemove}
    >
      {tag.name}
      <X size={13} aria-hidden />
    </button>
  ) : (
    <span {...props}>{tag.name}</span>
  );
}
