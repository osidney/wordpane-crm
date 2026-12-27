"use client";
import { useState } from "react";
import {
  Columns3,
  Filter,
  CheckSquare,
  ChevronUp,
  ChevronDown,
  Trash2,
} from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Button } from "@/components/ui/button";
import {
  defaults,
  levels,
  unassigned,
  completedColumn,
  normalizeSearch,
  taskSection,
  type TaskBoard,
  type BoardSection,
  type Preferences,
  type Advanced,
} from "@/lib/task-workspace";
import { TaskAppearance } from "./task-appearance";
import { TaskListPicker } from "./task-list-picker";
import { addDaysISO, dayIsoInTz, zonedWallClockToUtc } from "@/lib/time/slots";
import { taskAssignees, time, request, type Task, type TaskList } from "./model";
import type { Entry, Family } from "./timeline";
import s from "./productivity.module.css";
type Saved = Preferences["saved"][number];
export function filtered(e: Entry, f: Advanced, p: Preferences) {
  const t = e.task;
  if (f.folder && (!t?.listId || p.folders[t.listId] !== f.folder))
    return false;
  if (f.member && (!t || !taskAssignees(t).includes(f.member))) return false;
  if (f.priority !== "" && (!t || Number(f.priority) !== (t.priority ?? 0)))
    return false;
  if (f.tag && !t?.tags?.some((v) => v.name === f.tag)) return false;
  if (!f.flag) return true;
  if (!t) return false;
  return f.flag === "free"
    ? !t.assigneeId
    : f.flag === "recurring"
      ? !!t.seriesId
      : !!t[f.flag];
}
export function arrange(groups: Map<string, Family[]>, criteria: Advanced, board: TaskBoard) {
  const result = new Map<string, Family[]>();
  const sample = (f: Family) => f.root ?? f.children[0]!;
  for (const [d, list] of groups)
    for (const family of list) {
      const e = sample(family);
      const k = {
        date: d,
        priority: e.task ? levels[e.task.priority ?? 0]! : "Compromissos",
        list: e.task?.listName || "Sem lista",
        section: e.task ? taskSection(board, e.task.id).name : "Compromissos",
        member: e.detail || "Sem responsável",
        none: "Tarefas",
      }[criteria.group];
      if (!result.has(k)) result.set(k, []);
      result.get(k)!.push(family);
    }
  for (const items of result.values())
    items.sort((a, b) => {
      const x = sample(a).task,
        y = sample(b).task;
      return (
        Number(!!y?.pinned) - Number(!!x?.pinned) ||
        (criteria.sort === "priority"
          ? (y?.priority ?? 0) - (x?.priority ?? 0)
          : criteria.sort === "name"
            ? a.title.localeCompare(b.title, "pt-BR")
            : criteria.sort === "estimate"
              ? (y?.estimateMinutes ?? 0) - (x?.estimateMinutes ?? 0)
              : criteria.sort === "created"
                ? (y?.createdAt ?? "").localeCompare(x?.createdAt ?? "")
                : 0)
      );
    });
  if (criteria.group !== "section") return result;
  const ordered = new Map<string, Family[]>();
  for (const { name } of [unassigned, ...board.sections, { name: "Compromissos" }]) {
    const families = result.get(name);
    if (families) ordered.set(name, families);
  }
  return ordered;
}
export function SectionEditor({
  current,
  sections,
  save,
  close,
}: {
  current: BoardSection;
  sections: BoardSection[];
  save: (next: BoardSection[]) => void;
  close: () => void;
}) {
  const [value, set] = useState(current);
  const [remove, ask] = useState(false);
  const index = sections.findIndex((v) => v.id === current.id);
  const [position, move] = useState(index < 0 ? sections.length : index);
  const duplicate = [unassigned, completedColumn, ...sections].some(
    (sec) => sec.id !== value.id && normalizeSearch(sec.name) === normalizeSearch(value.name),
  );
  function apply() {
    const next = sections.filter((v) => v.id !== value.id);
    if (!remove)
      next.splice(position, 0, { ...value, name: value.name.trim() });
    save(next);
    close();
  }
  return (
    <CrmDialog
      title={index < 0 ? "Nova coluna" : "Editar coluna"}
      icon={Columns3}
      onClose={close}
      compact
      footer={
        <>
          <Button variant="outline" onClick={close}>
            Cancelar
          </Button>
          <Button disabled={!remove && (!value.name.trim() || duplicate)} onClick={apply}>
            {remove ? "Confirmar remoção" : "Salvar coluna"}
          </Button>
        </>
      }
    >
      <div className={s.stack}>
        <p>
          A organização das colunas é pessoal e vale para a lista selecionada.
        </p>
        <label>
          Nome da coluna
          <input
            data-dialog-autofocus
            maxLength={80}
            aria-invalid={!remove && duplicate}
            value={value.name}
            onChange={(e) => set({ ...value, name: e.target.value })}
          />
        </label>
        {!remove && duplicate && <small role="alert">Já existe uma coluna com esse nome.</small>}
        <div className={s.row}>
          <label>
            Cor
            <input
              type="color"
              value={value.color}
              onChange={(e) => set({ ...value, color: e.target.value })}
            />
          </label>
          <Button
            aria-label="Mover à esquerda"
            variant="outline"
            disabled={position === 0}
            onClick={() => move(position - 1)}
          >
            <ChevronUp size={16} />
          </Button>
          Posição {position + 1}
          <Button
            aria-label="Mover à direita"
            variant="outline"
            disabled={
              position >= (index < 0 ? sections.length : sections.length - 1)
            }
            onClick={() => move(position + 1)}
          >
            <ChevronDown size={16} />
          </Button>
        </div>
        {index >= 0 && (
          <label className={s.inline}>
            <input
              type="checkbox"
              checked={remove}
              onChange={(e) => ask(e.target.checked)}
            />
            Remover coluna e manter as tarefas sem seção
          </label>
        )}
      </div>
    </CrmDialog>
  );
}
export function Organize({
  prefs,
  save,
  criteria,
  set,
  items,
  names,
  listId,
  lists,
  snapshot,
  restore,
  reset,
  listMode,
}: {
  prefs: Preferences;
  save: (p: Preferences) => void;
  criteria: Advanced;
  set: (f: Advanced) => void;
  items: Task[];
  names: Map<string, string>;
  listId: string;
  lists: TaskList[];
  snapshot: Omit<Saved, "id" | "name">;
  restore: (v: Saved) => void;
  reset: () => void;
  listMode: boolean;
}) {
  const [visible, show] = useState(false),
    [name, rename] = useState(""),
    [folder, folderName] = useState("");
  const folders = [...new Set(Object.values(prefs.folders))].sort();
  const count = Object.keys(defaults).filter(
    (key) =>
      defaults[key as keyof Advanced] !== criteria[key as keyof Advanced],
  ).length;
  const select = (key: keyof Advanced, title: string, options: string[][]) => (
    <label>
      {title}
      <select
        value={criteria[key]}
        onChange={(e) => set({ ...criteria, [key]: e.target.value })}
      >
        {options.map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        aria-label={count ? `Organizar (${count})` : undefined}
        onClick={() => {
          show(true);
          folderName(prefs.folders[listId] || "");
        }}
      >
        <span className={s.filterIcon} data-active={count > 0 || undefined} aria-hidden>
          {count || <Filter size={15} />}
        </span>
        Organizar
      </Button>
      {visible && (
        <CrmDialog
          title="Organizar tarefas"
          icon={Filter}
          onClose={() => show(false)}
          footer={
            <>
              <Button variant="outline" onClick={reset}>
                Limpar filtros
              </Button>
              <Button onClick={() => show(false)}>Ver tarefas</Button>
            </>
          }
        >
          <TaskAppearance
            value={prefs.appearance}
            lists={lists}
            listId={listId}
            onChange={(appearance) => save({ ...prefs, appearance })}
          />
          <div className={s.stack}>
            {!!prefs.saved.length && (
              <div className={s.box}>
                <strong>Filtros salvos</strong>
                {prefs.saved.map((f) => (
                  <div className={s.row} key={f.id}>
                    <button
                      className={s.link}
                      onClick={() => {
                        restore(f);
                        show(false);
                      }}
                    >
                      {f.name}
                    </button>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={"Excluir filtro " + f.name}
                      onClick={() =>
                        save({
                          ...prefs,
                          saved: prefs.saved.filter((x) => x.id !== f.id),
                        })
                      }
                    >
                      <Trash2 size={14} />
                    </Button>
                  </div>
                ))}
              </div>
            )}
            <div className={s.grid}>
              {select("member", "Responsável", [["", "Todos"], ...[...names]])}
              {select("priority", "Prioridade", [
                ["", "Todas"],
                ...levels.map((v, i) => [String(i), v]),
              ])}
              {select("tag", "Etiqueta", [
                ["", "Todas"],
                ...[
                  ...new Set(
                    items
                      .flatMap((t) => t.tags?.map((tag) => tag.name) ?? [])
                      .concat(criteria.tag)
                      .filter(Boolean),
                  ),
                ].map((x) => [x, x]),
              ])}
              {select("flag", "Características", [
                ["", "Todas"],
                ["favorite", "Favoritas"],
                ["pinned", "Fixadas"],
                ["blocked", "Bloqueadas"],
                ["recurring", "Recorrentes"],
                ["free", "Sem responsável"],
              ])}
              {listMode &&
                select("sort", "Ordenar dentro do grupo", [
                  ["date", "Prazo"],
                  ["priority", "Prioridade"],
                  ["name", "Título"],
                  ["estimate", "Maior estimativa"],
                  ["created", "Mais recentes"],
                ])}
              {listMode &&
                select("group", "Agrupar por", [
                  ["date", "Dia"],
                  ["list", "Lista"],
                  ["section", "Seção do Kanban"],
                  ["member", "Responsável"],
                  ["priority", "Prioridade"],
                  ["none", "Sem agrupamento"],
                ])}
            </div>
            {select("folder", "Pasta", [
              ["", "Todas as pastas"],
              ...folders.map((x) => [x, x]),
            ])}
            {listId && listId !== "none" ? (
              <div className={s.row}>
                <label>
                  Pasta da lista selecionada
                  <input
                    list="folders"
                    maxLength={80}
                    placeholder="Sem pasta"
                    value={folder}
                    onChange={(e) => folderName(e.target.value)}
                  />
                  <datalist id="folders">
                    {folders.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </datalist>
                </label>
                <Button
                  variant="outline"
                  onClick={() => {
                    const next = { ...prefs.folders };
                    if (folder.trim()) next[listId] = folder.trim();
                    else delete next[listId];
                    save({ ...prefs, folders: next });
                    set({ ...criteria, folder: "" });
                  }}
                >
                  Salvar pasta
                </Button>
              </div>
            ) : (
              <small>
                Selecione uma lista na busca para colocá-la em uma pasta.
              </small>
            )}
            <div className={s.row}>
              <label>
                Salvar esta combinação
                <input
                  placeholder="Ex. Retornos urgentes"
                  maxLength={80}
                  value={name}
                  onChange={(e) => rename(e.target.value)}
                />
              </label>
              <Button
                variant="outline"
                disabled={
                  !name.trim() ||
                  prefs.saved.length >= 50 ||
                  snapshot.query.length > 200
                }
                onClick={() => {
                  save({
                    ...prefs,
                    saved: [
                      ...prefs.saved,
                      {
                        ...snapshot,
                        name: name.trim(),
                        id: crypto.randomUUID(),
                      },
                    ],
                  });
                  rename("");
                }}
              >
                Salvar filtro
              </Button>
            </div>
          </div>
        </CrmDialog>
      )}
    </>
  );
}
export function Bulk({
  tasks,
  names,
  timezone,
  today,
  update,
}: {
  tasks: Task[];
  names: Map<string, string>;
  timezone: string;
  today: string;
  update: () => void;
}) {
  const [visible, show] = useState(false),
    [ids, choose] = useState<string[]>([]),
    [mode, setMode] = useState("tomorrow"),
    [value, set] = useState(""),
    [error, report] = useState(""),
    [busy, wait] = useState(false);
  async function execute() {
    wait(true);
    report("");
    const failed: string[] = [];
    let message = "";
    for (const t of tasks.filter((x) => ids.includes(x.id))) {
      try {
        if (mode === "duplicate") {
          await request("/api/tasks", "POST", {
            title: (t.title + " (cópia)").slice(0, 250),
            description: t.description,
            descriptionHtml: t.descriptionHtml,
            priority: t.priority,
            estimateMinutes: t.estimateMinutes,
            tags: t.tags,
            listId: t.listId,
            requestId: crypto.randomUUID(),
          });
          continue;
        }
        const patch: Partial<Task> = {};
        if (mode === "priority")
          patch.priority = Number(value) as Task["priority"];
        else if (mode === "list") patch.listId = value || null;
        else if (mode === "owner") patch.assigneeId = value;
        else if (mode === "complete") patch.status = "done";
        else if (mode === "date" || mode === "tomorrow" || mode === "week") {
          const day =
            mode === "date"
              ? value
              : mode === "week"
                ? addDaysISO(
                    t.dueAt ? dayIsoInTz(new Date(t.dueAt), timezone) : today,
                    7,
                  )
                : addDaysISO(today, 1);
          const due = zonedWallClockToUtc(
            day,
            t.dueAt ? time(t.dueAt, timezone) : "09:00",
            timezone,
          );
          if (!due) throw Error("Horário indisponível.");
          patch.dueAt = due.toISOString();
          if (t.startAt && t.dueAt)
            patch.startAt = new Date(
              Date.parse(t.startAt) + due.getTime() - Date.parse(t.dueAt),
            ).toISOString();
        }
        await request("/api/tasks/" + t.id, "PATCH", {
          revision: t.revision,
          ...patch,
        });
      } catch (e) {
        failed.push(t.id);
        message = (e as Error).message;
      }
    }
    wait(false);
    update();
    choose(failed);
    if (failed.length)
      report(failed.length + " alterações não aplicadas. " + message);
    else show(false);
  }
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        disabled={!tasks.length}
        onClick={() => {
          show(true);
          choose([]);
          report("");
        }}
      >
        <CheckSquare size={15} />
        Selecionar
      </Button>
      {visible && (
        <CrmDialog
          title="Editar em conjunto"
          icon={CheckSquare}
          busy={busy}
          onClose={() => show(false)}
          footer={
            <>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => show(false)}
              >
                Cancelar
              </Button>
              <Button
                disabled={
                  busy ||
                  !ids.length ||
                  (["owner", "priority", "date"].includes(mode) && !value)
                }
                onClick={() => void execute()}
              >
                {busy ? "Aplicando…" : "Aplicar (" + ids.length + ")"}
              </Button>
            </>
          }
        >
          <fieldset className={s.stack} disabled={busy}>
            <label>
              Ação
              <select
                value={mode}
                onChange={(e) => {
                  setMode(e.target.value);
                  set("");
                }}
              >
                <option value="tomorrow">Agendar para amanhã</option>
                <option value="week">Adiar sete dias</option>
                <option value="date">Escolher dia</option>
                <option value="priority">Definir prioridade</option>
                <option value="owner">Alterar responsável</option>
                <option value="list">Mover para minha lista</option>
                <option value="complete">Concluir</option>
                <option value="duplicate">Duplicar como tarefa pessoal</option>
              </select>
            </label>
            {mode === "duplicate" && (
              <small>
                Copia título, descrição, lista, etiquetas, prioridade e
                estimativa. Não copia vínculos, prazos ou subtarefas.
              </small>
            )}
            {mode === "owner" && (
              <label>
                Responsável
                <select value={value} onChange={(e) => set(e.target.value)}>
                  <option value="">Escolha alguém</option>
                  {[...names].map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {mode === "priority" && (
              <label>
                Prioridade
                <select value={value} onChange={(e) => set(e.target.value)}>
                  <option value="">Escolha a prioridade</option>
                  {levels.map((v, i) => (
                    <option key={v} value={i}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {mode === "date" && (
              <label>
                Dia
                <input
                  type="date"
                  value={value}
                  onChange={(e) => set(e.target.value)}
                />
              </label>
            )}
            {mode === "list" && (
              <TaskListPicker
                label="Lista de destino"
                value={value}
                onChange={set}
              />
            )}
            <label className={s.inline}>
              <input
                type="checkbox"
                checked={ids.length === tasks.length && ids.length > 0}
                onChange={(e) =>
                  choose(e.target.checked ? tasks.map((t) => t.id) : [])
                }
              />
              Todas as tarefas editáveis do filtro
            </label>
            <div className={s.choices}>
              {tasks.map((t) => (
                <label key={t.id} className={s.inline}>
                  <input
                    type="checkbox"
                    checked={ids.includes(t.id)}
                    onChange={(e) =>
                      choose(
                        e.target.checked
                          ? [...ids, t.id]
                          : ids.filter((x) => x !== t.id),
                      )
                    }
                  />
                  {t.title}
                </label>
              ))}
            </div>
            {error && <p role="alert">{error}</p>}
          </fieldset>
        </CrmDialog>
      )}
    </>
  );
}
