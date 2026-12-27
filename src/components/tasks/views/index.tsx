"use client";
import { RecordBadges } from "@/components/record-labels";
import { useState, useRef, useEffect, type CSSProperties, type DragEvent } from "react";
import {
  CalendarDays,
  Columns3,
  ListChecks,
  GanttChartSquare,
  LayoutGrid,
  Check,
  Circle,
  Star,
  Pin,
  Clock3,
  MoreHorizontal,
  MessageCircle,
  ArrowUpRight,
  Plus,
  Pencil,
  Users,
  ChevronLeft,
  ChevronRight,
  Lock,
  CalendarClock,
} from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Button } from "@/components/ui/button";
import { time, localInput, type Task } from "../model";
import type { Entry } from "../timeline";
import { addDaysISO, zonedWallClockToUtc } from "@/lib/time/slots";
import {
  completedColumn,
  maxSections,
  taskSection,
  unassigned,
  type BoardSection,
  type TaskBoard,
} from "@/lib/task-workspace";
import {
  activeColumn,
  conflicts,
  priorities,
  calendarDays,
  interval,
  moveDates,
  quadrant,
} from "./planning";
import { TaskAttachmentButton } from "../attachment-preview";
import { SubtaskCount } from "../subtask-count";
import type { TaskCardAppearance } from "@/lib/task-card-appearance";
import { taskCardStyle, TaskMetadata, TaskPriority, type TaskRecords } from "../task-metadata";
import s from "./views.module.css";

const options = [
  { value: "list", label: "Lista", icon: ListChecks },
  { value: "kanban", label: "Kanban", icon: Columns3 },
  { value: "timeline", label: "Linha do tempo", icon: GanttChartSquare },
  { value: "calendar", label: "Calendário", icon: CalendarDays },
  { value: "matrix", label: "Matriz", icon: LayoutGrid },
] as const;
export type TaskView = (typeof options)[number]["value"];
export function ViewPicker({
  value,
  onChange,
}: {
  value: TaskView;
  onChange: (v: TaskView) => void;
}) {
  return (
      <div className={`${s.switcher} wp-section-tabs`} role="group" aria-label="Visualização">
        {options.map((v) => (
          <button
            type="button"
            key={v.value}
            aria-pressed={value === v.value}
            onClick={() => onChange(v.value)}
          >
            <v.icon size={16} />
            <span>{v.label}</span>
          </button>
        ))}
      </div>
  );
}
type Props = {
  view: TaskView;
  appearance: TaskCardAppearance;
  records: TaskRecords;
  onFileRemoved: () => void;
  rows: Entry[];
  all: Task[];
  today: string;
  timezone: string;
  names: Map<string, string>;
  open: (id: string) => void;
  manages: (t: Task) => boolean;
  toggle: (t: Task) => void;
  taskBoard: TaskBoard;
  history: boolean;
  filterKey: string;
  sectionFilter: string;
  clearFilters?: () => void;
  createInSection?: (sectionId: string) => void;
  move: (t: Task, id: string) => void;
  editSection: (s?: BoardSection) => void;
  patch: (t: Task, fields: Partial<Task>) => void;
  create?: (day: string) => void;
};
const tones = [
  "var(--text-3)",
  "var(--wp-blue)",
  "var(--wp-amber)",
  "var(--danger-text)",
];
const tone = (color?: string) =>
  ({ "--tone": color || "var(--accent)" }) as CSSProperties;
const labelDate = (day: string, month = true) =>
  new Date(day).toLocaleDateString("pt-BR", {
    timeZone: "UTC",
    day: "2-digit",
    month: month ? "short" : undefined,
  });
const display = (e: Entry, tz: string) =>
  e.day
    ? labelDate(e.day) + (e.iso && !e.allDay ? " · " + time(e.iso, tz) : "")
    : "Sem prazo";
const quadrants = ["Fazer agora", "Agendar", "Delegar", "Reavaliar"];
const captions = [
  "Importante e urgente",
  "Importante, sem urgência",
  "Urgente, menor prioridade",
  "Menor prioridade, sem urgência",
];
type DragAction = "move" | "start" | "end";
type Group = "section" | "person" | "priority";

export function TaskViews(props: Props) {
  const {
    view,
    rows,
    all,
    timezone: tz,
    today,
    open,
    manages,
    patch,
    taskBoard,
    history,
    filterKey,
    sectionFilter,
    clearFilters,
    createInSection,
    move,
    editSection,
    toggle,
    names,
    create,
  } = props;
  const { sections } = taskBoard;
  const [group, setGroup] = useState<Group>("section"),
    [selected, setSelected] = useState<{ id: string; filterKey: string } | null>(null);
  const [date, setDate] = useState(today),
    [scale, setScale] = useState<"month" | "week" | "day">("month"),
    [span, setSpan] = useState(14);
  const [editing, setEditing] = useState<Task | null>(null),
    [warning, warn] = useState("");
  const frame = useRef<HTMLDivElement>(null);
  const lanes = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = lanes.current;
    if (view !== "kanban" || !element || element.scrollWidth <= element.clientWidth) return;
    const lane = element.querySelector<HTMLElement>('[data-current="true"]');
    if (!lane) return;
    const frameRect = element.getBoundingClientRect();
    const cardRect = lane.getBoundingClientRect();
    if (cardRect.left < frameRect.left || cardRect.right > frameRect.right)
      element.scrollLeft += cardRect.left - frameRect.left;
  }, [view, group, filterKey, rows.length]);
  const dragging = useRef<{ id: string; action: DragAction } | null>(null);
  const overlaps = conflicts(all);
  const progress = new Map<string, { count: number; done: number }>();
  for (const t of all)
    if (t.parentId && t.parentTitle) {
      const prev = progress.get(t.parentId) ?? { count: 0, done: 0 };
      prev.count++;
      if (t.status === "done") prev.done++;
      progress.set(t.parentId, prev);
    }
  const mobileSections = [unassigned, ...sections];
  const sectionFor = (t: Task) => taskSection(taskBoard, t.id).id;
  function drag(t?: Task, action: DragAction = "move") {
    if (
      !t ||
      !manages(t) ||
      t.status === "done" ||
      view === "matrix" ||
      (view === "kanban" && group === "person")
    )
      return {};
    return {
      draggable: true,
      onDragStart: (e: DragEvent) => {
        e.stopPropagation();
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", t.id);
        dragging.current = { id: t.id, action };
        frame.current?.setAttribute("data-dragging", "");
      },
      onDragEnd: () => {
        dragging.current = null;
        frame.current?.removeAttribute("data-dragging");
      },
    };
  }
  function drop(apply: (task: Task, action: DragAction) => void) {
    return {
      onDragOver: (e: DragEvent) => {
        if (dragging.current) {
          e.preventDefault();
          e.currentTarget.setAttribute("data-over", "");
        }
      },
      onDragLeave: (e: DragEvent) =>
        e.currentTarget.removeAttribute("data-over"),
      onDrop: (e: DragEvent) => {
        e.currentTarget.removeAttribute("data-over");
        const current = dragging.current;
        dragging.current = null;
        frame.current?.removeAttribute("data-dragging");
        if (!current) return;
        e.preventDefault();
        warn("");
        const t = rows.find((r) => r.task?.id === current.id)?.task;
        if (t && manages(t) && t.status !== "done") apply(t, current.action);
      },
    };
  }
  function schedule(day: string) {
    return drop((t, action) => {
      const change = moveDates(t, day, tz, action);
      if (change) {
        patch(t, change);
        if (view === "calendar") setDate(day);
      } else warn("Confira o início e o prazo. Esse intervalo não é válido.");
    });
  }
  function title(e: Entry) {
    return e.task ? (
      <button
        type="button"
        className={s.title}
        onClick={() => open(e.task!.id)}
      >
        {e.title}
      </button>
    ) : (
      <a className={s.title} href={e.href}>
        {e.title} <ArrowUpRight size={14} />
      </a>
    );
  }
  function more(t: Task) {
    return manages(t) && t.status !== "done" ? (
      <button
        type="button"
        aria-label={"Ações de " + t.title}
        onClick={() => setEditing(t)}
      >
        <MoreHorizontal size={17} />
      </button>
    ) : null;
  }
  function card(e: Entry) {
    const t = e.task,
      pr = t?.priority ?? 0,
      children = t && progress.get(t.id);
    return (
      <article
        key={e.key}
        className={s.card}
        style={{
          ...tone(tones[pr]),
          ...(view === "kanban" && taskCardStyle(t, props.appearance, props.records)),
        }}
        {...drag(t)}
      >
        {t?.parentTitle && <small>Subtarefa · {t.parentTitle}</small>}
        <div className={s.row}>
          {t && manages(t) && (
            <button
              type="button"
              aria-label={(e.done ? "Reabrir " : "Concluir ") + e.title}
              onClick={() => toggle(t)}
            >
              {e.done ? <Check size={16} /> : <Circle size={16} />}
            </button>
          )}
          {title(e)}
          {t && more(t)}
        </div>
        {t && (
          <TaskMetadata
            listName={t.listName}
            section={group !== "section" || e.done || view !== "kanban" ? taskSection(taskBoard, t.id) : undefined}
            tags={t.tags}
            recordLabels={<RecordBadges kind="task" id={t.id} records={props.records} />}
          />
        )}
        <div className={s.meta}>
          {t?.pinned && <Pin size={14} aria-label="Fixada" />}
          {t?.favorite && <Star size={14} aria-label="Favorita" />}
          <TaskPriority level={pr} />
          <span
            data-late={
              !!e.day &&
              !e.done &&
              (e.allDay
                ? e.day < today
                : !!e.iso && Date.parse(e.iso) < Date.now())
            }
          >
            <Clock3 size={13} />
            {display(e, tz)}
          </span>
          {t && overlaps.has(t.id) && (
            <span data-late={true}>
              <CalendarClock size={13} />
              Conflito de horários
            </span>
          )}
          {t?.blocked && (
            <span>
              <Lock size={13} />
              Bloqueada
            </span>
          )}
        </div>
        <footer className={s.meta}>
          <span>
            <Users size={14} />
            {e.detail}
          </span>
          {children && <SubtaskCount completed={children.done} total={children.count} />}
          {!!t?.attachmentCount && <TaskAttachmentButton task={t} onRemoved={props.onFileRemoved} />}
          {!!t?.commentCount && (
            <span>
              <MessageCircle size={13} />
              {t.commentCount}
            </span>
          )}
        </footer>
      </article>
    );
  }
  function board(matrix: boolean) {
    const columns = matrix
      ? quadrants.map((name, i) => ({
          id: String(i),
          name,
          color: tones[3 - i],
        }))
      : group === "section"
        ? history ? [completedColumn] : [...mobileSections, completedColumn]
        : group === "person"
          ? Array.from(
              new Set(rows.map((e) => e.task?.assigneeId ?? "")),
              (id) => ({
                id,
                name: id ? names.get(id) || "Responsável" : "Sem responsável",
                color: "var(--wp-teal)",
              }),
            )
          : priorities
              .map((name, i) => ({ id: String(i), name, color: tones[i] }))
              .reverse();
    const grouped = new Map<string, Entry[]>();
    for (const e of rows) {
      const key = matrix
        ? String(quadrant(e, today))
        : group === "section"
          ? e.done
            ? completedColumn.id
            : e.task
              ? sectionFor(e.task)
              : ""
          : group === "person"
            ? e.task?.assigneeId || ""
            : String(e.task?.priority ?? 0);
      const found = grouped.get(key) || [];
      found.push(e);
      grouped.set(key, found);
    }
    const preferred = selected?.filterKey === filterKey
      ? selected.id
      : group === "section" && sectionFilter
        ? sectionFilter === "none" ? "" : sectionFilter
        : undefined;
    const active = activeColumn(columns, grouped, preferred);
    return (
      <>
        {matrix ? (
          <p className={s.note}>
            Prioridade média ou alta indica importância. Prazos até hoje indicam
            urgência.
          </p>
        ) : (
          <div className={s.tools} data-board-tools>
            <label>
              <span>Agrupar por</span>
              <select
                aria-label="Agrupar por"
                value={group}
                onChange={(e) => {
                  setSelected(null);
                  setGroup(e.target.value as Group);
                }}
              >
                <option value="section">Seção</option>
                <option value="person">Responsável principal</option>
                <option value="priority">Prioridade</option>
              </select>
            </label>
            {group === "section" && !history && (
              <Button size="sm" variant="outline" onClick={() => editSection()}
                disabled={sections.length >= maxSections}
                title={sections.length >= maxSections ? "Limite de 40 seções por quadro" : undefined}>
                <Plus size={15} />
                Nova seção
              </Button>
            )}
          </div>
        )}
        {!matrix && !rows.length && clearFilters && (
          <div className={s.noMatches}>
            <span role="status">Nenhum resultado</span>
            <Button size="sm" variant="outline" onClick={clearFilters}>Limpar filtros</Button>
          </div>
        )}
        {!matrix && columns.length > 0 && (
          <select
            className={s.mobile}
            aria-label="Escolher coluna"
            value={active}
            onChange={(e) => setSelected({ id: e.target.value, filterKey })}
          >
            {columns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({grouped.get(c.id)?.length || 0})
              </option>
            ))}
          </select>
        )}
        <div
          ref={lanes}
          className={matrix ? s.matrix : s.board}
          data-appearance={!matrix && props.appearance.style !== "default" ? props.appearance.style : undefined}
        >
          {columns.map((c) => {
            const items = grouped.get(c.id) ?? [],
              section = sections.find((x) => x.id === c.id);
            return (
              <section
                className={s.lane}
                key={c.id}
                data-current={c.id === active}
                style={tone(c.color)}
                {...(!matrix && !history && group !== "person"
                  ? drop((t) => {
                      if (group === "priority")
                        patch(t, {
                          priority: Number(c.id) as Task["priority"],
                        });
                      else if (c.id === completedColumn.id) toggle(t);
                      else if (c.id !== sectionFor(t)) move(t, c.id);
                    })
                  : {})}
              >
                <header>
                  <h3 title={c.name}>{c.name}</h3>
                  <b>{items.length}</b>
                  {!matrix && group === "section" && c.id !== completedColumn.id && createInSection && (
                    <button
                      type="button"
                      onClick={() => createInSection(c.id)}
                      title={"Criar tarefa em " + c.name}
                      aria-label={"Criar tarefa em " + c.name}
                    >
                      <Plus size={16} />
                    </button>
                  )}
                  {!matrix && group === "section" && section && (
                    <button
                      type="button"
                      onClick={() => editSection(section)}
                      aria-label={"Editar seção " + c.name}
                    >
                      <Pencil size={14} />
                    </button>
                  )}
                </header>
                {matrix && <small>{captions[Number(c.id)]}</small>}
                {items.map(card)}
                {!items.length && (
                  <p className={s.empty}>
                    {c.id === completedColumn.id && !history
                      ? "Arraste para concluir. Consulte o histórico em Concluídas."
                      : "Nenhum item"}
                  </p>
                )}
              </section>
            );
          })}
        </div>
      </>
    );
  }
  function planner(timeline: boolean) {
    const days = timeline
      ? Array.from({ length: span }, (_, i) => addDaysISO(date, i))
      : calendarDays(date, scale);
    const first = days[0]!,
      last = days[days.length - 1]!;
    const dated = rows.map((e) => ({ e, ...interval(e, tz) }));
    const visible = dated.filter(
      (x) => x.start && x.start <= last && x.end >= first,
    );
    const unscheduled = dated.filter((x) => !x.start);
    const selectedRows = visible.filter(
      (x) => x.start <= date && x.end >= date,
    );
    const month = !timeline && scale === "month";
    const advance = (n: number) =>
      setDate(
        addDaysISO(
          month ? date.slice(0, 7) + "-01" : date,
          month ? (n < 0 ? -1 : 31) : n * days.length,
        ).slice(0, month ? 7 : 10) + (month ? "-01" : ""),
      );
    return (
      <>
        <div className={s.tools}>
          <div>
            <button aria-label="Período anterior" onClick={() => advance(-1)}>
              <ChevronLeft size={17} />
            </button>
            <strong>
              {month
                ? new Date(date).toLocaleDateString("pt-BR", {
                    month: "long",
                    year: "numeric",
                    timeZone: "UTC",
                  })
                : labelDate(first) +
                  (first === last ? "" : " – " + labelDate(last)) +
                  " · " +
                  last.slice(0, 4)}
            </strong>
            <button aria-label="Próximo período" onClick={() => advance(1)}>
              <ChevronRight size={17} />
            </button>
          </div>
          <div>
            <button onClick={() => setDate(today)}>Hoje</button>
            {timeline ? (
              <select
                aria-label="Intervalo"
                value={span}
                onChange={(e) => setSpan(+e.target.value)}
              >
                {[7, 14, 30].map((n) => (
                  <option value={n} key={n}>
                    {n} dias
                  </option>
                ))}
              </select>
            ) : (
              <select
                aria-label="Escala do calendário"
                value={scale}
                onChange={(e) => setScale(e.target.value as typeof scale)}
              >
                <option value="month">Mês</option>
                <option value="week">Semana</option>
                <option value="day">Dia</option>
              </select>
            )}
          </div>
        </div>
        {timeline ? (
          <>
            <p className={s.note}>
              Arraste a barra até a nova data de entrega ou ajuste as
              extremidades. Use as ações da tarefa para definir horários.
            </p>
            <div
              className={s.scroll}
              tabIndex={0}
              aria-label="Cronograma"
              role="region"
            >
              <div
                className={s.timeline}
                style={
                  {
                    "--mobile-range": `7.45rem repeat(${days.length},3rem)`,
                    gridTemplateColumns: `minmax(12rem,1fr) repeat(${days.length},minmax(3rem,1fr))`,
                  } as CSSProperties
                }
              >
                <strong>Tarefa</strong>
                {days.map((d) => (
                  <button
                    key={d}
                    data-today={d === today}
                    {...schedule(d)}
                    onClick={() => create?.(d)}
                    disabled={!create}
                    aria-label={"Criar em " + d}
                  >
                    {d.slice(8)}
                    <small>{labelDate(d).slice(6)}</small>
                  </button>
                ))}
                {visible.map(({ e, start, end }, i) => {
                  const t = e.task;
                  const col = days.indexOf(start < first ? first : start) + 2;
                  const stop = days.indexOf(end > last ? last : end) + 3;
                  return (
                    <div className={s.track} key={e.key}>
                      <div style={{ gridRow: i + 2, gridColumn: 1 }}>
                        <div className={s.taskName}>
                          {title(e)}
                          {t && overlaps.has(t.id) && (
                            <small>Conflito de horários</small>
                          )}
                          {t?.blocked && <small>Dependência pendente</small>}
                        </div>
                        {!!t?.attachmentCount && <TaskAttachmentButton task={t} onRemoved={props.onFileRemoved} />}
                        {t && more(t)}
                      </div>
                      {days.map((day, j) => (
                        <span
                          key={day}
                          style={{ gridRow: i + 2, gridColumn: j + 2 }}
                          data-today={day === today}
                          {...schedule(day)}
                        />
                      ))}
                      <div
                        className={s.bar}
                        style={{
                          gridColumn: col + "/" + stop,
                          gridRow: i + 2,
                          ...tone(tones[t?.priority ?? 0]),
                        }}
                        {...drag(t)}
                        title={e.title + " · " + display(e, tz)}
                      >
                        {t && manages(t) && !e.done && (
                          <span {...drag(t, "start")} title="Ajustar início" />
                        )}
                        <small>{e.iso ? time(e.iso, tz) : ""}</small>
                        {t && manages(t) && !e.done && (
                          <span {...drag(t, "end")} title="Ajustar prazo" />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            {!visible.length && (
              <p className={s.empty}>Nenhum item neste período.</p>
            )}
          </>
        ) : (
          <>
            {scale !== "day" && (
              <div className={s.calendar}>
                {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((x) => (
                  <strong key={x}>{x}</strong>
                ))}
                {days.map((day) => {
                  const items = visible.filter(
                    (x) => x.start <= day && x.end >= day,
                  );
                  return (
                    <button
                      key={day}
                      aria-pressed={day === date}
                      data-today={day === today}
                      data-out={month && day.slice(0, 7) !== date.slice(0, 7)}
                      aria-label={
                        day +
                        ", " +
                        items.length +
                        " itens" +
                        (day === today ? ", hoje" : "")
                      }
                      onClick={() => setDate(day)}
                      {...schedule(day)}
                    >
                      <b>{Number(day.slice(8))}</b>
                      {items.length > 0 && <em>{items.length}</em>}
                      {items.slice(0, 2).map(({ e }) => (
                        <span
                          key={e.key}
                          {...drag(e.task)}
                          style={tone(tones[e.task?.priority ?? 0])}
                        >
                          {e.title}
                        </span>
                      ))}
                    </button>
                  );
                })}
              </div>
            )}
            <div className={s.tools}>
              <strong>
                {date === today ? "Hoje · " : ""}
                {labelDate(date)} · {selectedRows.length}{" "}
                {selectedRows.length === 1 ? "item" : "itens"}
              </strong>
              {create && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => create(date)}
                >
                  <Plus size={14} />
                  Nova tarefa
                </Button>
              )}
            </div>
            <div className={s.cards}>
              {selectedRows.map(({ e }) => card(e))}
            </div>
          </>
        )}
        {unscheduled.length > 0 && (
          <details open={!visible.length}>
            <summary>Sem data ({unscheduled.length})</summary>
            <div className={s.cards}>{unscheduled.map(({ e }) => card(e))}</div>
          </details>
        )}
      </>
    );
  }
  return (
    <div ref={frame} className={s.frame}>
      {warning && <p role="alert">{warning}</p>}
      {view === "kanban" || view === "matrix"
        ? board(view === "matrix")
        : view === "timeline" || view === "calendar"
          ? planner(view === "timeline")
          : null}
      {editing && (
        <Quick
          task={editing}
          choices={mobileSections}
          section={sectionFor(editing)}
          onClose={() => setEditing(null)}
          {...props}
        />
      )}
    </div>
  );
}
function Quick({
  task: t,
  choices,
  timezone,
  section,
  onClose,
  move,
  toggle,
  patch,
}: Props & {
  task: Task;
  choices: BoardSection[];
  section: string;
  onClose: () => void;
}) {
  const [error, setError] = useState("");
  return (
    <CrmDialog
      compact
      title="Organizar tarefa"
      description={t.title}
      icon={CalendarClock}
      onClose={onClose}
    >
      <form
        className={s.quick}
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const fields: Partial<Task> = {};
          for (const key of ["startAt", "dueAt"] as const) {
            const value = String(data.get(key));
            if (value === localInput(t[key] ?? null, timezone)) continue;
            const [day, hour] = value.split("T");
            const date =
              day && hour ? zonedWallClockToUtc(day, hour, timezone) : null;
            if (
              value &&
              (!date || localInput(date.toISOString(), timezone) !== value)
            ) {
              setError("Confira as datas e os horários.");
              return;
            }
            fields[key] = date?.toISOString() ?? null;
          }
          const result = { ...t, ...fields };
          if (
            result.startAt &&
            result.dueAt &&
            Date.parse(result.startAt) > Date.parse(result.dueAt)
          ) {
            setError("O início deve ser anterior ao prazo.");
            return;
          }
          const priority = Number(data.get("priority")) as Task["priority"];
          if (priority !== (t.priority ?? 0)) fields.priority = priority;
          const dest = String(data.get("section"));
          if (dest !== section) move(t, dest);
          if (Object.keys(fields).length) patch(t, fields);
          onClose();
        }}
      >
        <label>
          Mover para
          <select name="section" defaultValue={section}>
            {choices.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Prioridade
          <select name="priority" defaultValue={t.priority ?? 0}>
            {priorities.map((p, i) => (
              <option key={i} value={i}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <label>
          Início
          <input
            type="datetime-local"
            name="startAt"
            defaultValue={localInput(t.startAt ?? null, timezone)}
          />
        </label>
        <label>
          Prazo
          <input
            type="datetime-local"
            name="dueAt"
            defaultValue={localInput(t.dueAt, timezone)}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <div>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              toggle(t);
              onClose();
            }}
          >
            Concluir tarefa
          </Button>
          <Button type="submit">Salvar</Button>
        </div>
      </form>
    </CrmDialog>
  );
}
