import { ChevronDown, ChevronUp, ListChecks } from "lucide-react";
import { useId } from "react";
import s from "./tasks.module.css";

export function SubtaskCount({ completed, total, toggle }: {
  completed: number;
  total: number;
  toggle?: { title: string; expanded: boolean; onClick: () => void };
}) {
  const descriptionId = useId();
  if (!total) return null;
  const description = completed + " de " + total +
    (total === 1 ? " subtarefa concluída" : " subtarefas concluídas");
  const props = { className: s.progress, "data-complete": completed === total, title: description };
  const count = <><ListChecks size={15} aria-hidden />{completed}/{total}</>;
  if (!toggle) {
    return <span {...props} role="img" aria-label={description}>{count}</span>;
  }

  const Arrow = toggle.expanded ? ChevronUp : ChevronDown;
  return (
    <button
      {...props}
      type="button"
      aria-expanded={toggle.expanded}
      aria-label={(toggle.expanded ? "Recolher" : "Expandir") + " subtarefas de " + toggle.title}
      aria-describedby={descriptionId}
      onClick={toggle.onClick}
    >
      {count}
      <Arrow size={13} aria-hidden />
      <small id={descriptionId} hidden>{description}</small>
    </button>
  );
}
