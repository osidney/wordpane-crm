"use client";
import { RecordBadges, useRecordLinks } from "@/components/record-labels";

import { SectionPicker } from "../ui/section-picker";
import { TaskFlows } from "@/components/task-flows";
import { ViewPicker, TaskViews, type BoardSection } from "./views";
import { Insights, Planner } from "./planner";
import { Organize, SectionEditor, Bulk, filtered, arrange } from "./organize";
import { defaults, levels, type Preferences } from "@/lib/task-workspace";
import ux from "./productivity.module.css";
import { Focus } from "./focus";
import { ContactAvatar } from "../avatar";
import r from "../routine.module.css";
import { Flag,Play,Pause,CalendarPlus } from "lucide-react";
import { useEffect, useState, useRef } from "react";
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
import { pendingTask, routineGroups, timeline, type Entry, type Family } from "./timeline";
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
  { id: "team", label: "Equipe", icon: UsersRound },
] as const;
const entryIcons = {
  task: ListTodo,
  action: BriefcaseBusiness,
  booking: Video,
  charge: Receipt,
  scheduled: Send,
  prospect: Radar,
  return: MessagesSquare,
  followup: MessagesSquare,
};

export function TaskWorkspace({
  team,
  timezone,
  initialNew,
  origin,
  canBook = true,
  canCharge = true,
  canDelete,
  initialPrefs,
  initialRevision,
  canAI,
}: {
  team: TeamDirectory;
  timezone: string;
  initialNew: boolean;
  origin: DraftOrigin | null;
  canBook?: boolean;
  canCharge?: boolean;
  canDelete: boolean;
  initialPrefs: Preferences;
  initialRevision: number;
  canAI: boolean;
}) {
  const router = useRouter();
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [showTools, setShowTools] = useState(false);
  const [view, setView] = useState<View>("all"),
    [scope, setScope] = useState<Scope | "team">("mine"),
    [span, setSpan] = useState(7);
  const [listId, setListId] = useState("");
  const [prefs, store] = useState(initialPrefs);
  const revision = useRef(initialRevision),
    queue = useRef(Promise.resolve());
  const [criteria, setCriteria] = useState(defaults);
  const [section, edit] = useState<BoardSection | null>(null);
  const [planning, plan] = useState<string | null>(null);
  const key = listId || "all";
  const board = prefs.boards[key] ?? {
    mode: "list" as const,
    sections: [
      {
        id: "10000000-0000-4000-8000-000000000001",
        name: "Em andamento",
        color: "#2563eb",
      },
      {
        id: "10000000-0000-4000-8000-000000000002",
        name: "Em revisão",
        color: "#a855f7",
      },
    ],
    positions: {},
  };
  const mode = board.mode;
  const save = (settings: Preferences) => {
    store(settings);
    queue.current = queue.current.then(async () => {
      if (revision.current < 0) {
        setError("Recarregue a página antes de alterar o quadro.");
        return;
      }
      try {
        const result = await request<{ revision: number }>(
          "/api/tasks/workspace",
          "PUT",
          { revision: revision.current, settings },
        );
        revision.current = result.revision;
      } catch (e) {
        revision.current = -1;
        setError("Preferências não salvas. " + (e as Error).message);
      }
    });
  };
  const saveBoard = (delta: Partial<typeof board>) =>
    save({
      ...prefs,
      boards: { ...prefs.boards, [key]: { ...board, ...delta } },
    });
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
        setVersion((previous) => previous + 1);
      }
    }, 60000);
    return () => clearInterval(timer);
  }, []);
  const today = dayIsoInTz(new Date(now), timezone),
    end = addDaysISO(today, span);
  const native = useData<{ items: Task[] }>(
    "/api/tasks?scope=" + (scope === "team" ? "mine" : scope),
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
  const familyDetail = (t: Task) =>
    taskAssignees(t)
      .map((id) => names.get(id))
      .filter(Boolean)
      .join(", ") || "Sem responsável";
  const records=useRecordLinks("task",(native.data?.items??[]).map(t=>t.id).sort());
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
  const listed = listId
    ? entries.filter((e) => e.task && (e.task.listId || "none") === listId)
    : entries;
  const late = (e: Entry) =>
    !e.done && !!e.iso && (e.allDay ? e.day < today : Date.parse(e.iso) < now);
  const matches = (e: Entry, v: View) =>
    v === "all"
      ? pendingTask(e)
      : v === "done"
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
      filtered(e, criteria, prefs) &&
      (view === "all" || view === "done" || !filter || e.kind === filter) &&
      (!text ||
        normalize(
          [
            e.title,
            e.detail,
            e.task?.parentTitle,
            ...(e.task?.tags ?? []).map((t) => t.name),
            ...((e.task && records?.links.get(e.task.id))||[]).map(id=>records?.data.labels.find(l=>l.id===id)?.name),
          ].join(" "),
        ).includes(text)),
  );
  const groupDay = (e: Entry) =>
    view === "done" && e.task
      ? dayIsoInTz(new Date(e.task.completedAt || e.task.updatedAt), timezone)
      : e.day;
  const [fold, setFold] = useState(new Set<string>());
  const routine = view==="all" && criteria.group==="date";
  const arranged = arrange(
    timeline(rows, native.data?.items ?? [], view === "done", groupDay),
    criteria,
  );
  const groups = routine ? routineGroups(arranged,today) : arranged;
  const previousScope = (next: Scope | "team") => {
    setScope(next);setFold(new Set());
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
  const byId = new Map(native.data?.items.map((t) => [t.id, t]));
  const manages = (t?: Task) =>
    !!t &&
    (t.creatorId === team.current || taskAssignees(t).includes(team.current));

  const editable = (t: Task) =>
    canDelete && (manages(t) || manages(byId.get(t.parentId ?? "")));
  async function patch(t: Task, fields: Partial<Task> & {timer?:"start"|"stop"}) {
    if (!editable(t) || changing) return;
    setChanging(t.id);
    setError("");
    try {
      await request("/api/tasks/" + t.id, "PATCH", {
        revision: t.revision,
        ...fields,
      });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setChanging("");
      update();
    }
  }
  const [focused,setFocused]=useState("");
  const candidates=listed.flatMap(e=>e.task&&!e.done&&editable(e.task)?[e.task]:[]);
  const focus=candidates.find(t=>t.id===focused)??candidates.find(t=>t.timerStartedAt)??candidates.find(t=>!t.blocked&&t.dueAt&&dayIsoInTz(new Date(t.dueAt),timezone)===today)??candidates.find(t=>!t.blocked);
  function runTimer(t:Task){
    setFocused(t.id);
    void patch(t,{timer:t.timerStartedAt?"stop":"start"});
  }
  const daily=listed.filter(e=>e.task&&e.day===today);
  const completed=daily.filter(e=>e.done).length;
  const percent=daily.length?Math.round(100*completed/daily.length):0;
  const schedule=useData<{items:{title:string;time?:string;status:string;href:string}[]}>(
    mode==="list"&&scope==="mine"&&canBook?"/api/tasks/daily-agenda?day="+today:null,version);
  async function toggle(t: Task) {
    if (changing) return;
    setChanging(t.id);
    setError("");
    try {
      await request("/api/tasks/" + t.id, "PATCH", {
        revision: t.revision,
        status: t.status === "done" ? "open" : "done",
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
    const label = (
      <>
        <progress
          value={f.completed}
          max={f.total}
          aria-label="Subtarefas concluídas"
        />
        {f.completed} de {f.total} {f.total === 1 ? "concluída" : "concluídas"}
      </>
    );
    if (!f.children.length) return <span className={s.progress}>{label}</span>;
    return (
      <button
        className={s.progress}
        aria-expanded={!fold}
        aria-label={
          (fold ? "Expandir" : "Recolher") + " subtarefas de " + f.title
        }
        onClick={() =>
          setCollapsed((prev) => {
            const next = new Set(prev);
            if (fold) next.delete(f.key);
            else next.add(f.key);
            return next;
          })
        }
      >
        {label}
        {fold ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
      </button>
    );
  }

  function renderEntry(e: Entry, family?: Family, showParentInfo = false) {
    const t = e.task;
    const parent =
      t?.parentId && t.parentTitle ? byId.get(t.parentId) : undefined;
    const editable = canDelete && (manages(t) || manages(parent));
    const stamp = e.done && t ? t.completedAt || t.updatedAt : e.iso;
    const day = groupDay(e);
    const date =
      day === today
        ? "Hoje"
        : day &&
          new Date(day + "T12:00:00Z")
            .toLocaleDateString("pt-BR", {
              day: "numeric",
              month: "short",
              timeZone: "UTC",
              year:
                day.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric",
            })
            .replace(" de ", " ")
            .replace(".", "");
    const Icon = entryIcons[e.kind];
    const owner=t&&team.members.find(m=>m.id===t.assigneeId);
    const text = (
      <>
        <strong className={e.done ? s.finished : undefined}>{e.title}</strong>
        {t && <RecordBadges kind="task" id={t.id} records={records}/>}
        <small className={s.rowMeta}>
          {!t && <span>{commitmentNames[e.kind as Commitment["kind"]]}</span>}
          {t?.pinned && <span>Fixada</span>}
          {t?.favorite && <span>★ Favorita</span>}
          {!!t?.priority && (
            <span>Prioridade {levels[t.priority]?.toLowerCase()}</span>
          )}
          {t?.blocked && <span>Bloqueada</span>}
          {t?.tags?.map((tag) => (
            <span
              key={tag.name}
              style={{ borderInlineStart: "3px solid " + tag.color }}
            >
              {tag.name}
            </span>
          ))}
          {t?.seriesId && <span>Recorrente</span>}
          {t?.parentId && !t.parentTitle && <span>Subtarefa</span>}
          {t?.listName &&
            (showParentInfo || !parent || parent.listId !== t.listId) && (
              <span className={s.listTag}>
                <Folder size={12} />
                {t.listName}
              </span>
            )}
          {e.detail &&
            (showParentInfo ||
              !parent ||
              e.detail !== familyDetail(parent)) && <span>{e.detail}</span>}
        </small>
      </>
    );
    return (
      <div className={s.taskRow}>
        {t ? (
          <button
            type="button"
            role="checkbox"
            aria-checked={e.done}
            aria-label={(e.done ? "Reabrir " : "Concluir ") + t.title}
            disabled={!editable || !!changing}
            className={s.check}
            onClick={() => void toggle(t)}
          >
            <Check size={15} aria-hidden />
          </button>
        ) : (
          <Icon size={18} className={s.externalIcon} />
        )}
        {t ? (
          <button className={s.item} onClick={() => open(e.key)}>
            {text}
          </button>
        ) : (
          <Link className={s.item} href={e.href!}>
            {text}
            <ArrowUpRight size={14} />
          </Link>
        )}
        {owner&&<span title={owner.name} className={s.owner}><ContactAvatar size="sm" name={owner.name} seed={owner.id} src={owner.photo}/></span>}
        {t&&<Flag size={16} data-level={t.priority??0} className={s.flag} aria-label={levels[t.priority??0]}/>}
        <span
          className={s.due}
          data-late={late(e)}
          data-today={!e.done && day === today}
        >
          <Clock3 size={14} aria-hidden />
          {late(e) && "Atrasada · "}
          {e.done && "Concluída · "}
          {day ? (
            <time dateTime={stamp ?? day}>
              {date}
              {stamp && !e.allDay
                ? " · " + time(stamp, timezone)
                : " · Dia todo"}
            </time>
          ) : (
            "Sem prazo"
          )}
        </span>
        {family && progress(family)}
        {t&&editable&&!e.done&&<button className={s.play} disabled={!!changing||(!t.timerStartedAt&&t.blocked)} onClick={()=>runTimer(t)} aria-label={(t.timerStartedAt?"Pausar":"Iniciar")+" cronômetro de "+t.title}>{t.timerStartedAt?<Pause size={15}/>:<Play size={15}/>}</button>}
        {t &&
          canDelete &&
          (t.creatorId === team.current || t.assigneeId === team.current) && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={s.deleteRow}
              aria-label={"Excluir tarefa: " + t.title}
              title="Excluir tarefa"
              onClick={() => setDeleting(t)}
            >
              <Trash2 size={15} aria-hidden />
            </Button>
          )}
      </div>
    );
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
            <div className={ux.row} data-task-actions>
              {canDelete && <TaskFlows onCreated={update} />}
              <Insights
                items={listed.flatMap((e) => (e.task ? [e.task] : []))}
                names={names}
                today={today}
                timezone={timezone}
                open={open}
              />
              {canDelete && (
                <Button
                  size="sm"
                  onClick={() => {
                    setCreating(true);
                    setInitialOrigin(null);
                  }}
                >
                  <Plus size={16} aria-hidden /> Nova tarefa
                </Button>
              )}
            </div>
          }
        />
        <div className={s.layout}>
          <SectionPicker<View>
            mobileOnly
            label="Planejamento de tarefas"
            value={view}
            options={views.map(({ id, label, icon }) => ({
              value: id,
              icon,
              label: busy || failed ? label : label + " (" + m.get(id) + ")",
            }))}
            onChange={(id) => {
              setView(id);setFold(new Set());
              setCollapsed(new Set());
              setFilter("");
            }}
          >
            <nav className={s.views} aria-label="Planejamento de tarefas">
              {views.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  className={`wp-metric ${s.viewCard}`}
                  data-view={id}
                  aria-pressed={view === id}
                  onClick={() => {
                    setView(id);setFold(new Set());
                    setCollapsed(new Set());
                    setFilter("");
                  }}
                >
                  <span className={s.viewIcon}>
                    <Icon size={19} aria-hidden />
                  </span>
                  <strong aria-hidden={busy || !!failed}>
                    {busy || failed ? "—" : m.get(id)}
                  </strong>
                  <span className={s.viewLabel}>{label}</span>
                </button>
              ))}
            </nav>
          </SectionPicker>
          <div className={s.split} data-list={mode==="list"||undefined}>
          <section className={s.list} aria-label="Lista de tarefas">
            <div className={ux.bar+" "+s.viewBar}>
              <ViewPicker
                value={mode}
                onChange={(mode) => saveBoard({ mode })}
              />
              <div className={ux.row}>
                <Organize
                  prefs={prefs}
                  save={save}
                  items={native.data?.items ?? []}
                  names={names}
                  listId={listId}
                  criteria={criteria}
                  set={setCriteria}
                  listMode={mode === "list"}
                  snapshot={{
                    criteria,
                    query,
                    listId,
                    scope,
                    view,
                    span: span as 0 | 7 | 30,
                    origin: filter,
                  }}
                  restore={(f) => {
                    setCriteria(f.criteria);
                    setQuery(f.query);
                    setListId(f.listId);
                    setScope(f.scope);
                    setView(f.view);
                    setSpan(f.span);
                    setFilter(f.origin);
                    setCollapsed(new Set());
                  }}
                  reset={() => {
                    setCriteria(defaults);
                    setQuery("");
                    setFilter("");
                    setListId("");
                  }}
                />
                {canDelete && (
                  <>
                    <Bulk
                      tasks={rows.flatMap((e) =>
                        e.task && editable(e.task) ? [e.task] : [],
                      )}
                      names={names}
                      timezone={timezone}
                      today={today}
                      update={update}
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => plan("")}
                    >
                      <CalendarPlus size={15} />
                      Planejar
                    </Button>
                  </>
                )}
              </div>
            </div>
            <div className={s.listHead} data-compact={view!=="next"||undefined}>
              <div className={s.listHeading}>
                <span className={s.listHeadingIcon}>
                  <ListChecks size={18} aria-hidden />
                </span>
                <h2>{views.find((x) => x.id === view)?.label}</h2>
                {!busy && !failed && (
                  <span className="wp-count" aria-live="polite">
                    {rows.length}
                    <span className="sr-only">
                      {rows.length === 1 ? " item na lista" : " itens na lista"}
                    </span>
                  </span>
                )}
              </div>
              {view === "all" && (
                <span className={s.hint}>
                  {scope === "team" ? "Tarefas acessíveis à sua conta · " : ""}
                  Somente pendentes
                </span>
              )}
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
            <button
              type="button"
              className={s.toolsToggle}
              aria-controls="task-search-tools"
              aria-expanded={showTools}
              onClick={() => setShowTools(!showTools)}
            >
              <Search size={16} aria-hidden />
              {showTools
                ? "Ocultar busca e filtros"
                : "Buscar e filtrar · " +
                  scopes.find((item) => item.id === scope)?.label}
              {(query || listId || filter) && (
                <span className="wp-count">
                  {[query, listId, filter].filter(Boolean).length}
                </span>
              )}
            </button>
            <div
              id="task-search-tools"
              data-expanded={showTools}
              className={s.tools}
            >
              <label className={s.toolField}>
                Buscar tarefa
                <span className={s.search}>
                  <Search size={16} aria-hidden />
                  <input
                    aria-label="Buscar na lista"
                    type="search"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);setFold(new Set());
                      setCollapsed(new Set());
                    }}
                    placeholder="Buscar tarefa ou subtarefa"
                  />
                </span>
              </label>
              <label className={s.toolField}>Responsabilidade
                <select aria-label="Responsabilidade" value={scope} onChange={e=>previousScope(e.target.value as typeof scope)}>
                  {scopes.map(v=><option key={v.id} value={v.id}>{v.label}</option>)}
                </select>
              </label>
              <TaskListPicker
                label="Filtrar por lista"
                value={listId}
                onChange={(id) => {
                  setCollapsed(new Set());
                  setListId(id);setFold(new Set());
                  if (id) setFilter("");
                }}
                filter
              />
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
            {!busy && !failed && mode === "list" && !rows.length && (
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
                      setCriteria(defaults);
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
            {error && (
              <div className={s.alert} role="alert">
                {error} <button onClick={() => setError("")}>Fechar</button>
              </div>
            )}
            {!failed && !busy && mode !== "list" && (
              <TaskViews
                view={mode}
                rows={rows}
                all={native.data?.items ?? []}
                today={today}
                timezone={timezone}
                names={names}
                open={open}
                manages={editable}
                toggle={toggle}
                sections={board.sections}
                positions={board.positions}
                patch={patch}
                move={(task, id) => {
                  const positions = { ...board.positions };
                  if (id) positions[task.id] = id;
                  else delete positions[task.id];
                  saveBoard({ positions });
                }}
                editSection={(v) =>
                  edit(
                    v ?? {
                      id: crypto.randomUUID(),
                      name: "",
                      color: "#00865b",
                    },
                  )
                }
                create={canDelete ? plan : undefined}
              />
            )}
            {mode === "list" &&
              [...groups].map(([day, items]) => (
                <div className={s.day} key={day}>
                  <header className={s.dayHeader} data-late={day==="Atrasadas"||undefined}>
                    {routine?<button aria-expanded={!fold.has(day)} onClick={()=>setFold(prev=>{const next=new Set(prev); if(next.has(day))next.delete(day);else next.add(day);return next})}>{fold.has(day)?<ChevronDown size={16}/>:<ChevronUp size={16}/>}{day}<span className="wp-count">{items.reduce((n,f)=>n+Number(!!f.root)+f.children.length,0)}</span></button>:<>
                    <CalendarDays size={17} aria-hidden />
                    <h3>
                      {criteria.group !== "date"
                        ? day
                        : day
                          ? (day === today
                              ? "Hoje · "
                              : day === addDaysISO(today, 1)
                                ? "Amanhã · "
                                : "") +
                            new Date(day + "T12:00:00Z").toLocaleDateString(
                              "pt-BR",
                              {
                                day: "numeric",
                                month: "long",
                                timeZone: "UTC",
                                year:
                                  day.slice(0, 4) === today.slice(0, 4)
                                    ? undefined
                                    : "numeric",
                              },
                            )
                          : "Sem prazo"}
                    </h3></>}
                  </header>
                  <ul hidden={routine&&fold.has(day)}>
                    {items.map((f) => (
                      <li className={s.family} key={f.key}>
                        {f.root ? (
                          renderEntry(f.root, f)
                        ) : (
                          <div className={s.taskRow}>
                            <Folder size={18} className={s.externalIcon} />
                            <button
                              className={s.item}
                              onClick={() => open(f.key)}
                            >
                              <strong>{f.title}</strong>
                              <small className={s.rowMeta}>
                                Tarefa principal
                              </small>
                            </button>
                            {progress(f)}
                          </div>
                        )}
                        {!collapsed.has(f.key) && f.children.length > 0 && (
                          <ul className={s.children}>
                            {f.children.map((child) => (
                              <li key={child.key}>
                                {renderEntry(child, undefined, !f.root)}
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
          </section>
          {mode==="list"&&!busy&&!failed&&<aside className={r.rail}>
            <div className={r.summary}>
              <div className={r.line}><div><small>Progresso de hoje</small><strong>{completed} de {daily.length} {daily.length===1?"tarefa":"tarefas"}</strong>
              <p>{daily.length?daily.length===completed?"Tudo concluído":(daily.length-completed)+" por concluir":"Sem tarefas para hoje"}</p></div>
              <div className={r.ring} style={{"--progress":percent+"%"} as React.CSSProperties}>{percent}%</div></div>
              <button className={r.link} onClick={()=>{setView("today");setFilter("task");setQuery("");setCriteria(defaults);setCollapsed(new Set())}}>Ver tarefas de hoje <ArrowUpRight size={15}/></button>
            </div>
            {focus&&<Focus task={focus} busy={!!changing} run={()=>runTimer(focus)}/>}
            {canBook&&scope==="mine"&&<div className={r.box}><h3><CalendarDays size={18}/> Na agenda de hoje</h3>
              {schedule.data?.items.map(e=><Link key={e.href} href={e.href} className={r.slot}><div className={r.stamp}>{e.time||"Dia todo"}<span>{e.status}</span></div><b>{e.title}</b></Link>)}
              {schedule.error?<p>Não foi possível consultar a agenda.</p>:!schedule.data?<p>Consultando agenda…</p>:!schedule.data.items.length&&<p>Sem compromissos adicionais hoje.</p>}
              <Link className={r.link} href="/agenda">Abrir agenda <ArrowUpRight size={15}/></Link>
            </div>}
          </aside>}
          </div>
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
      {planning !== null && (
        <Planner
          items={listed.flatMap((e) => (e.task ? [e.task] : []))}
          day={planning}
          names={names}
          timezone={timezone}
          today={today}
          canWrite={canDelete}
          canAI={canAI}
          listId={listId}
          update={update}
          open={open}
          close={() => plan(null)}
        />
      )}
      {section && (
        <SectionEditor
          current={section}
          sections={board.sections}
          save={(sections) =>
            saveBoard({
              sections,
              positions: Object.fromEntries(
                Object.entries(board.positions).filter(([, id]) =>
                  sections.some((s) => s.id === id),
                ),
              ),
            })
          }
          close={() => edit(null)}
        />
      )}
      {creating && (
        <TaskDialog
          id={null}
          initialListId={listId && listId !== "none" ? listId : undefined}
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
