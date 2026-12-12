"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlarmClock,
  BriefcaseBusiness,
  Send,
  MessagesSquare,
  Radar,
  Receipt,
  Video,
  ArrowUpRight,
  Calendar,
  CalendarDays,
  CheckCheck,
  CornerDownRight,
  ChevronRight,
  CircleCheck,
  Clock3,
  FileCheck2,
  Folder,
  Inbox,
  ListChecks,
  ListTodo,
  Plus,
  Search,
  Share2,
  Trash2,
  UserRound,
  UsersRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import type { TeamDirectory } from "@/lib/work-queue";
import { addDaysISO, dayIsoInTz } from "@/lib/time/slots";
import { useData } from "@/components/prospecting/common";
import { TaskListPicker } from "./task-list-picker";
import { DeleteTaskDialog } from "./delete-task-dialog";
import { TaskDialog } from "./task-dialog";
import {
  commitmentNames,
  time,
  type Commitment,
  type DraftOrigin,
  type Scope,
  taskAssignees,
  type Task,
} from "./model";
import s from "./tasks.module.css";

const views = [
  { id: "all", label: "Todas as tarefas", icon: ListTodo },
  { id: "today", label: "Hoje", icon: CalendarDays },
  { id: "next", label: "Próximos dias", icon: Calendar },
  { id: "late", label: "Atrasadas", icon: AlarmClock },
  { id: "undated", label: "Sem prazo", icon: Inbox },
  { id: "done", label: "Concluídas", icon: CheckCheck },
] as const;
type View = (typeof views)[number]["id"];
const scopes = [
  { id: "mine", label: "Minhas tarefas", icon: UserRound },
  { id: "shared", label: "Compartilhadas comigo", icon: Share2 },
  { id: "delegated", label: "Delegadas por mim", icon: UsersRound },
] as const;
type Entry = {
  key: string;
  title: string;
  detail: string;
  day: string;
  iso: string | null;
  kind: "task" | Commitment["kind"];
  done: boolean;
  allDay: boolean;
  task?: Task;
  href?: string;
};
const entryIcons = {
  task: ListTodo, action: BriefcaseBusiness, booking: Video, charge: Receipt,
  scheduled: Send, prospect: Radar, return: MessagesSquare, followup: MessagesSquare,
};

const shortMonth = new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" });

const fullDay = (day: string) =>
  new Date(day + "T12:00:00Z").toLocaleDateString("pt-BR", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

export function TaskWorkspace({
  team,
  timezone,
  initialNew,
  origin,
  canBook = true,
  canCharge = true,
  canDelete,
}: {
  team: TeamDirectory;
  timezone: string;
  initialNew: boolean;
  origin: DraftOrigin | null;
  canBook?: boolean;
  canCharge?: boolean;
  canDelete: boolean;
}) {
  const router = useRouter();
  const [view, setView] = useState<View>("today"),
    [scope, setScope] = useState<Scope>("mine"),
    [span, setSpan] = useState(7);
  const [listId, setListId] = useState("");
  const [filter, setFilter] = useState(""),
    [query, setQuery] = useState(""),
    [version, setVersion] = useState(0);
  const [deleting, setDeleting] = useState<Task | null>(null);
  const [creating, setCreating] = useState(initialNew);
  const [initialOrigin, setInitialOrigin] = useState(origin);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") {
        setNow(Date.now());
        setVersion(previous => previous + 1);
      }
    }, 60000);
    return () => clearInterval(timer);
  }, []);
  const today = dayIsoInTz(new Date(now), timezone),
    end = addDaysISO(today, span);
  const native = useData<{ items: Task[] }>(
    "/api/tasks?scope=" + scope,
    version,
  );
  const commitments = useData<{ items: Commitment[] }>(
    scope === "mine"
      ? "/api/tasks/commitments?" +
          (span === 0
            ? "upcoming=all"
            : "to=" + addDaysISO(today, Math.max(30, span)))
      : null,
    version,
  );
  const names = new Map(team.members.map((m) => [m.id, m.name]));
  const entries: Entry[] = (native.data?.items || [])
    .filter(
      (t) =>
        scope !== "mine" ||
        taskAssignees(t).includes(team.current) ||
        (!t.assigneeId && t.creatorId === team.current),
    )
    .map((t) => ({
      key: t.id,
      kind: "task",
      title: t.title,
      detail: taskAssignees(t).map(id=>names.get(id)).filter(Boolean).join(", ") || "Sem responsável",
      day: t.dueAt ? dayIsoInTz(new Date(t.dueAt), timezone) : "",
      iso: t.dueAt,
      allDay: false,
      done: t.status === "done",
      task: t,
    }));
  if (scope === "mine")
    for (const c of commitments.data?.items || [])
      entries.push({
        key: c.kind + ":" + c.id,
        kind: c.kind,
        title: c.title,
        detail: c.detail,
        day: c.day,
        iso: c.dueAt,
        allDay: c.allDay,
        done: false,
        href: c.href,
      });
  const listed = listId ? entries.filter(e => e.task && (e.task.listId || "none") === listId) : entries;
  const late = (e: Entry) =>
    !e.done && !!e.iso && (e.allDay ? e.day < today : Date.parse(e.iso) < now);
  const matches = (e: Entry, v: View) =>
    v === "all" ? !!e.task : v === "done"
      ? e.done
      : !e.done &&
        (v === "today"
          ? e.day === today
          : v === "next"
            ? e.day > today && (span === 0 || e.day <= end)
            : v === "undated"
              ? !e.day
              : late(e));
  const normalize = (v: string) =>
    v
      .toLocaleLowerCase("pt-BR")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  const text = normalize(query.trim());
  const rows = listed.filter(
    (e) =>
      matches(e, view) &&
      (view === "all" || !filter || e.kind === filter) &&
      (!text || normalize([e.title, e.detail, e.task?.parentTitle].join(" ")).includes(text)),
  );
  const groupDay = (e: Entry) =>
    view === "done" && e.task
      ? dayIsoInTz(new Date(e.task.completedAt || e.task.updatedAt), timezone)
      : e.day;
  rows.sort((a, b) =>
    view === "done"
      ? Date.parse(b.task!.completedAt || b.task!.updatedAt) -
        Date.parse(a.task!.completedAt || a.task!.updatedAt)
      : (a.iso ? Date.parse(a.iso) : 0) - (b.iso ? Date.parse(b.iso) : 0) ||
        a.title.localeCompare(b.title, "pt-BR"),
  );
  const groups = new Map<string, Entry[]>();
  for (const e of rows) {
    const key = groupDay(e);
    const list = groups.get(key) || [];
    list.push(e);
    groups.set(key, list);
  }
  const previousScope = (next: Scope) => {
    setScope(next);
    setFilter("");
    setQuery("");
  };
  const open = (id: string) => {
    router.push("/tarefas/" + encodeURIComponent(id));
  };
  const close = () => {
    setCreating(false);
    setInitialOrigin(null);
    if (window.location.search)
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname,
      );
  };
  const update = () => {
    setVersion((v) => v + 1);
    window.dispatchEvent(new Event("action-reminders-changed"));
  };
  const busy =
    (!native.data && !native.error) ||
    (scope === "mine" && !commitments.data && !commitments.error);
  const failed = native.error || (scope === "mine" && commitments.error);
  const m = new Map(
    views.map((v) => [v.id, listed.filter((e) => matches(e, v.id)).length]),
  );
  return (
    <main className={s.page}>
      <div className={s.content}>
        <PageHeader
          className={s.hero}
          icon={ListChecks}
          title="Tarefas"
          description={fullDay(today)}
          actions={
            <Button size="sm" onClick={() => {
              setCreating(true);
              setInitialOrigin(null);
            }}>
              <Plus size={16} aria-hidden /> Nova tarefa
            </Button>
          }
        />
        <div className={s.layout}>
          <nav className={s.views} aria-label="Planejamento de tarefas">
            {views.map(({ id, label, icon: Icon }) => (
              <button key={id} className={`wp-metric ${s.viewCard}`} data-view={id} aria-pressed={view === id}
                onClick={() => setView(id)}>
                <span className={s.viewIcon}><Icon size={19} aria-hidden /></span>
                <strong aria-hidden={busy || !!failed}>{busy || failed ? "—" : m.get(id)}</strong>
                <span className={s.viewLabel}>{label}</span>
              </button>
            ))}
          </nav>
          <section className={s.list} aria-label="Lista de tarefas">
            <div className={s.listHead}>
              <div className={s.listHeading}>
                <span className={s.listHeadingIcon}><ListChecks size={18} aria-hidden /></span>
                <h2>{views.find((x) => x.id === view)?.label}</h2>
                {!busy && !failed && <span className="wp-count" aria-live="polite">{rows.length}<span className="sr-only">{rows.length === 1 ? " item na lista" : " itens na lista"}</span></span>}
              </div>
              {view === "next" && (
                <select
                  aria-label="Período futuro"
                  value={span}
                  onChange={(e) => setSpan(Number(e.target.value))}
                >
                  <option value="7">Próximos 7 dias</option>
                  <option value="30">Próximos 30 dias</option>
                  <option value="0">Todos os prazos futuros</option>
                </select>
              )}
            </div>
            <nav aria-label="Responsabilidade" className={s.scopes}>
              {scopes.map(({ id, label, icon: Icon }) => (
                <button key={id} aria-pressed={scope === id} onClick={() => previousScope(id)}>
                  <Icon size={15} aria-hidden />{label}
                </button>
              ))}
            </nav>
            <div className={s.tools}>
              <label className={s.toolField}>
                Buscar tarefa
                <span className={s.search}>
                  <Search size={16} aria-hidden />
                  <input
                    aria-label="Buscar na lista"
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Buscar na lista"
                  />
                </span>
              </label>
              <TaskListPicker label="Filtrar por lista" value={listId} onChange={id => { setListId(id); if (id) {setView("all");setFilter("");} }} filter/>
              {scope === "mine" && view !== "all" && (
                <label className={s.toolField}>
                  Origem
                  <select
                    aria-label="Origem das tarefas"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                  >
                    <option value="">Todas as origens</option>
                    <option value="task">Tarefas da equipe</option>
                    {Object.entries(commitmentNames).map(([k, v]) => (
                      <option value={k} key={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {failed && (
              <div role="alert" className={s.alert}>
                {failed}{" "}
                <button type="button" onClick={() => setVersion((v) => v + 1)}>
                  Tentar novamente
                </button>
              </div>
            )}
            {busy && (
              <p className={s.loading} role="status">
                Carregando tarefas…
              </p>
            )}
            {!busy && !failed && !rows.length && (
              <div className={s.empty}>
                <span>
                  <FileCheck2 size={27} />
                </span>
                <h3>
                  {filter || query || listId
                    ? "Nenhum resultado"
                    : view === "done"
                      ? "Nenhuma tarefa concluída"
                      : view === "late"
                        ? "Nenhuma tarefa atrasada"
                        : "Nenhuma tarefa para esta lista"}
                </h3>
                {filter || query || listId ? (
                  <button
                    onClick={() => {
                      setQuery("");
                      setFilter("");
                      setListId("");
                    }}
                  >
                    Limpar filtros
                  </button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setCreating(true);
                      setInitialOrigin(null);
                    }}
                  >
                    <Plus size={14} />
                    Criar tarefa
                  </Button>
                )}
              </div>
            )}
            {[...groups].map(([day, items]) => (
              <div className={s.day} key={day}>
                <header className={s.dayHeader}>
                  <span className={s.dayMark} data-today={day === today} aria-hidden>
                    {day ? <><small>{shortMonth.format(new Date(day + "T12:00:00Z")).replace(".", "")}</small><strong>{Number(day.slice(8))}</strong></> : <Inbox size={19} aria-hidden />}
                  </span>
                  <div>
                    <h3>{day ? fullDay(day) : "Sem prazo definido"}</h3>
                  </div>
                  <span className={s.dayCount}>{items.length} {items.length === 1 ? "item" : "itens"}</span>
                </header>
                <ul>
                  {items.map((e) => {
                    const Icon = e.done ? CircleCheck : entryIcons[e.kind];
                    const overdue = late(e);
                    const stamp = view === "done" && e.task ? e.task.completedAt || e.task.updatedAt : e.iso;
                    const inner = (
                      <>
                        <span className={s.rowTime}>
                          {e.allDay ? "Dia todo" : stamp && <time dateTime={stamp}>{time(stamp, timezone)}</time>}
                        </span>
                        <span className={s.rowIcon} data-kind={e.kind}>
                          <Icon size={18} aria-hidden />
                        </span>
                        <span className={s.rowText}>
                          <strong>{e.title}</strong>
                          <small className={s.rowMeta}><span className={s.origin}>{e.kind === "task" ? (e.task?.parentId ? "Subtarefa" : e.task?.seriesId ? "Recorrente" : "Tarefa") : commitmentNames[e.kind]}</span>
                            {e.task?.listName && <span className={s.listTag}><Folder size={12}/>{e.task.listName}</span>}
                            {e.detail && <span>{e.detail}</span>}
                          </small>
                          {e.task?.parentTitle && (
                            <small className={s.rowParent}>
                              <CornerDownRight size={13} aria-hidden />
                              <span>Tarefa principal · <b>{e.task.parentTitle}</b></span>
                            </small>
                          )}
                        </span>
                        <span className={s.due} data-late={overdue} data-done={e.done}>
                          {e.done ? <><CircleCheck size={13} aria-hidden /> Concluída</>
                            : overdue && <><Clock3 size={13} aria-hidden /> Atrasada</>}
                        </span>
                        {e.kind === "task" ? (
                          <ChevronRight className={s.rowArrow} size={16} aria-hidden />
                        ) : (
                          <ArrowUpRight className={s.rowArrow} size={16} aria-hidden />
                        )}
                      </>
                    );
                    return (
                      <li key={e.key} data-kind={e.kind} data-late={overdue} data-done={e.done}>
                        {e.task ? (
                          <div className={s.taskRow}>
                            <button className={s.item} onClick={() => open(e.key)}>
                              {inner}
                            </button>
                            {canDelete && (e.task.creatorId === team.current || e.task.assigneeId === team.current) && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className={s.deleteRow}
                                aria-label={"Excluir tarefa: " + e.task.title}
                                title="Excluir tarefa"
                                onClick={() => setDeleting(e.task ?? null)}
                              >
                                <Trash2 size={16} aria-hidden />
                              </Button>
                            )}
                          </div>
                        ) : (
                          <Link className={s.item} href={e.href!}>
                            {inner}
                          </Link>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>
        </div>
      </div>
      {deleting && (
        <DeleteTaskDialog
          task={deleting}
          onCancel={() => setDeleting(null)}
          onDeleted={() => {
            setDeleting(null);
            update();
          }}
        />
      )}
      {creating && (
        <TaskDialog
          id={null}
          team={team}
          timezone={timezone}
          origin={creating ? initialOrigin : null}
          canBook={canBook}
          canCharge={canCharge}
          onClose={close}
          onCreated={(id) => {
            open(id);
            update();
          }}
          onUpdated={update}
        />
      )}
    </main>
  );
}
