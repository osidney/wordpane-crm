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
  Check,
  ChevronUp,
  ChevronDown,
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
  request,
  time,
  type Commitment,
  type DraftOrigin,
  type Scope,
  taskAssignees,
  type Task,
} from "./model";
import { pendingTask, timeline, type Entry, type Family } from "./timeline";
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
const entryIcons = {
  task: ListTodo, action: BriefcaseBusiness, booking: Video, charge: Receipt,
  scheduled: Send, prospect: Radar, return: MessagesSquare, followup: MessagesSquare,
};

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
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [view, setView] = useState<View>("all"),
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
  const familyDetail = (t: Task) => taskAssignees(t).map(id=>names.get(id)).filter(Boolean).join(", ") || "Sem responsável";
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
      detail: familyDetail(t),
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
    v === "all" ? pendingTask(e) : v === "done"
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
      (view === "all" || view === "done" || !filter || e.kind === filter) &&
      (!text || normalize([e.title, e.detail, e.task?.parentTitle].join(" ")).includes(text)),
  );
  const groupDay = (e: Entry) =>
    view === "done" && e.task
      ? dayIsoInTz(new Date(e.task.completedAt || e.task.updatedAt), timezone)
      : e.day;
  const groups = timeline(rows, native.data?.items ?? [], view === "done", groupDay);
  const previousScope = (next: Scope) => {
    setScope(next);
    setCollapsed(new Set());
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
  const [changing, setChanging] = useState("");
  const [error, setError] = useState("");
  const byId = new Map(native.data?.items.map(t => [t.id, t]));
  const manages = (t?: Task) => !!t && (t.creatorId === team.current || taskAssignees(t).includes(team.current));

  async function toggle(t: Task) {
    if (changing) return;
    setChanging(t.id);
    setError("");
    try {
      await request("/api/tasks/" + t.id, "PATCH", {
        revision: t.revision, status: t.status === "done" ? "open" : "done",
      });
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setChanging("");
      update();
    }
  }

  function progress(f: Family) {
    if (!f.total) return null;
    const fold = collapsed.has(f.key);
    const label = <><progress value={f.completed} max={f.total} aria-label="Subtarefas concluídas"/>
      {f.completed} de {f.total} {f.total === 1 ? "concluída" : "concluídas"}</>;
    if (!f.children.length) return <span className={s.progress}>{label}</span>;
    return <button className={s.progress} aria-expanded={!fold}
      aria-label={(fold ? "Expandir" : "Recolher") + " subtarefas de " + f.title}
      onClick={() => setCollapsed(prev => {
        const next = new Set(prev);
        if (fold) next.delete(f.key); else next.add(f.key);
        return next;
      })}>
      {label}{fold ? <ChevronDown size={15}/> : <ChevronUp size={15}/>}
    </button>;
  }

  function renderEntry(e: Entry, family?: Family, showParentInfo = false) {
    const t = e.task;
    const parent = t?.parentId && t.parentTitle ? byId.get(t.parentId) : undefined;
    const editable = canDelete && (manages(t) || manages(parent));
    const stamp = e.done && t ? t.completedAt || t.updatedAt : e.iso;
    const day = groupDay(e);
    const date = day === today ? "Hoje" : day && new Date(day+"T12:00:00Z").toLocaleDateString("pt-BR", {
      day:"numeric",month:"short", timeZone:"UTC", year: day.slice(0,4) === today.slice(0,4) ? undefined : "numeric",
    }).replace(" de ", " ").replace(".", "");
    const Icon = entryIcons[e.kind];
    const text = <><strong className={e.done ? s.finished : undefined}>{e.title}</strong>
      <small className={s.rowMeta}>
        {!t && <span>{commitmentNames[e.kind as Commitment["kind"]]}</span>}
        {t?.seriesId && <span>Recorrente</span>}
        {t?.parentId && !t.parentTitle && <span>Subtarefa</span>}
        {t?.listName && (showParentInfo || !parent || parent.listId !== t.listId) && <span className={s.listTag}><Folder size={12}/>{t.listName}</span>}
        {e.detail && (showParentInfo || !parent || e.detail !== familyDetail(parent)) && <span>{e.detail}</span>}
      </small></>;
    return <div className={s.taskRow}>
      {t ? <button type="button" role="checkbox" aria-checked={e.done}
        aria-label={(e.done ? "Reabrir " : "Concluir ") + t.title}
        disabled={!editable || !!changing} className={s.check} onClick={() => void toggle(t)}>
        <Check size={15} aria-hidden/>
      </button> : <Icon size={18} className={s.externalIcon}/>}
      {t ? <button className={s.item} onClick={() => open(e.key)}>{text}</button>
        : <Link className={s.item} href={e.href!}>{text}<ArrowUpRight size={14}/></Link>}
      <span className={s.due} data-late={late(e)} data-today={!e.done && day === today}>
        <Clock3 size={14} aria-hidden/>
        {late(e) && "Atrasada · "}{e.done && "Concluída · "}
        {day ? <time dateTime={stamp ?? day}>{date}{stamp && !e.allDay ? " · " + time(stamp, timezone) : " · Dia todo"}</time> : "Sem prazo"}
      </span>
      {family && progress(family)}
      {t && canDelete && (t.creatorId === team.current || t.assigneeId === team.current) && (
        <Button type="button" variant="ghost" size="icon" className={s.deleteRow}
          aria-label={"Excluir tarefa: " + t.title} title="Excluir tarefa" onClick={() => setDeleting(t)}>
          <Trash2 size={15} aria-hidden/>
        </Button>
      )}
    </div>;
  }
  return (
    <main className={s.page}>
      <div className={s.content}>
        <PageHeader
          className={s.hero}
          icon={ListChecks}
          title="Tarefas"
          description="Organize os prazos e acompanhe as subtarefas da equipe."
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
                onClick={() => { setView(id); setCollapsed(new Set()); setFilter(""); }}>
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
              {view === "all" && <span className={s.hint}>Somente pendentes · Ordenadas pelo próximo prazo</span>}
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
                  <Icon size={15} aria-hidden /><span className={s.longLabel}>{label}</span><span className={s.shortLabel}>{id === "mine" ? "Minhas" : id === "shared" ? "Compartilhadas" : "Delegadas"}</span>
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
                    onChange={(e) => {setQuery(e.target.value);setCollapsed(new Set());}}
                    placeholder="Buscar tarefa ou subtarefa"
                  />
                </span>
              </label>
              <TaskListPicker label="Filtrar por lista" value={listId} onChange={id => { setCollapsed(new Set()); setListId(id); if (id) setFilter(""); }} filter/>
              {scope === "mine" && view !== "all" && view !== "done" && (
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
            {error && <div className={s.alert} role="alert">{error} <button onClick={()=>setError("")}>Fechar</button></div>}
            {[...groups].map(([day, items]) => (
              <div className={s.day} key={day}>
                <header className={s.dayHeader}>
                  <CalendarDays size={17} aria-hidden/>
                  <h3>{day ? (day === today ? "Hoje · " : day === addDaysISO(today,1) ? "Amanhã · " : "") +
                    new Date(day+"T12:00:00Z").toLocaleDateString("pt-BR", {
                      day:"numeric", month:"long", timeZone:"UTC", year:day.slice(0,4) === today.slice(0,4) ? undefined : "numeric",
                    }) : "Sem prazo"}</h3>
                </header>
                <ul>
                  {items.map(f => <li className={s.family} key={f.key}>
                    {f.root ? renderEntry(f.root, f) : <div className={s.taskRow}>
                      <Folder size={18} className={s.externalIcon}/>
                      <button className={s.item} onClick={()=>open(f.key)}>
                        <strong>{f.title}</strong><small className={s.rowMeta}>Tarefa principal</small>
                      </button>
                      {progress(f)}
                    </div>}
                    {!collapsed.has(f.key) && f.children.length > 0 &&
                      <ul className={s.children}>{f.children.map(child =>
                        <li key={child.key}>{renderEntry(child, undefined, !f.root)}</li>)}</ul>}
                  </li>)}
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
