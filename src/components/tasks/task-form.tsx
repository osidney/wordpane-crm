"use client";
import { initialPlanning, PlanningEditor } from "./productivity";
import { useEffect, useId, useRef, useState } from "react";
import type { TeamDirectory } from "@/lib/work-queue";
import { zonedWallClockToUtc } from "@/lib/time/slots";
import { recurrenceOptions } from "@/lib/time/task-recurrence";
import { CalendarClock, ListTodo, Repeat2, UsersRound, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PendingFiles, taskPayload, useTaskFiles } from "./task-files";
import { TaskListPicker } from "./task-list-picker";
import { TaskRichEditor, type TaskEditorValue } from "./task-rich-editor";
import { LinkPicker } from "./link-picker";
import {
  dateTime,
  linkKinds,
  localInput,
  RequestError,
  request,
  sameLink,
  type DraftOrigin,
  type ResolvedLink,
  type Task,
  type TaskDetail,
} from "./model";
import s from "./tasks.module.css";

export function TaskForm({
  detail,
  initialListId = "",
  team,
  timezone,
  origin,
  onSave,
  onCancel,
  onDelete,
  onReload,
  setWorking,
}: {
  detail?: TaskDetail;
  initialListId?: string;
  team: TeamDirectory;
  timezone: string;
  origin: DraftOrigin | null;
  onSave: (t: Task) => void;
  onCancel: () => void;
  onDelete?: () => void;
  onReload: () => void;
  setWorking: (b: boolean) => void;
}) {
  const task = detail?.task, series = detail?.recurrence;
  const [planning,setPlanning]=useState(()=>initialPlanning(task,timezone));
  const [weekdays,setWeekdays]=useState(series?.weekdays??[]);
  const initialFrequency = series?.weekdays?.length?"weekdays":series ? recurrenceOptions.find(option =>
    option.frequency === series.frequency && option.interval === series.interval)?.value ?? "custom" : "";
  const [frequency, setFrequency] = useState<string>(initialFrequency);
  const [interval, setIntervalDays] = useState(series?.interval ?? 7);
  const [leadDays, setLeadDays] = useState(series?.leadDays ?? 1);
  const [changeSeries, setChangeSeries] = useState(false);
  const [active, setActive] = useState(series?.active ?? true);
  const [copySettings, setCopySettings] = useState(false);
  const [listId, setListId] = useState(task?.listId || initialListId);
  const [title, setTitle] = useState(task?.title || origin?.title || ""),
    [description, setDescription] = useState<TaskEditorValue | null>(null);
  const [assignee, setAssignee] = useState(task?.assigneeId || team.current),
    [people, setPeople] = useState(task?.participantIds || []),
    [additional, setAdditional] = useState(task?.coassigneeIds || []);
  const otherAssignees = additional.filter(id => id !== assignee);
  const otherMembers = team.members.filter(member => member.id !== assignee);
  const [due, setDue] = useState(localInput(task?.dueAt || null, timezone)),
    [reminder, setReminder] = useState(task?.reminderMinutes?.toString() || "");
  const [links, setLinks] = useState<ResolvedLink[]>(() => {
    if (detail)
      return detail.task.links.map(
        (l) =>
          detail.resolvedLinks.find((r) => sameLink(r, l)) || {
            ...l,
            label: linkKinds[l.kind] + " indisponível",
            href: "",
          },
      );
    return origin
      ? [
          {
            ...origin.link,
            label: linkKinds[origin.link.kind] + " de origem",
            href: "",
          },
        ]
      : [];
  });
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const queue = useTaskFiles(busy);
  const key = useRef("");
  const [stale, setStale] = useState(false);
  const choices = ["", "0", "5", "15", "30", "60", "1440"];
  const [custom, setCustom] = useState(!choices.includes(reminder));
  const needsDue = planning.reminders.length>0 || custom || reminder !== "" || (!series && !!frequency);
  const dueHint = useId();
  useEffect(() => {
    if (!origin) return;
    const c = new AbortController();
    request<{ items: ResolvedLink[] }>(
      "/api/tasks/links?" +
        new URLSearchParams({ kind: origin.link.kind, id: origin.link.id }),
      "GET",
      undefined,
      c.signal,
    )
      .then((r) => {
        if (c.signal.aborted) return;
        const hit = r.items.find((l) => sameLink(l, origin.link));
        if (hit) {
          setLinks((v) => v.map((l) => (sameLink(l, hit) ? hit : l)));
          setTitle((v) => v || hit.label.slice(0, 250));
          if (hit.kind === "message" || hit.kind === "emailMessage" || hit.kind === "nativeMail") {
            try {
              const draftKey = "crm:task-message-draft";
              const draft = JSON.parse(
                sessionStorage.getItem(draftKey) || "null",
              );
              if (draft?.id === hit.id && typeof draft.text === "string") {
                const initialText = draft.text.slice(0, 16000);
                setDescription((v) => v || {text:initialText,html:null});
                sessionStorage.removeItem(draftKey);
              }
            } catch {
              // O vínculo continua disponível quando o navegador bloqueia o armazenamento.
            }
          }
        } else
          setError(
            "Não foi possível localizar o registro de origem. Confira o vínculo antes de salvar.",
          );
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [origin]);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !title.trim()) return;
    const descriptionText = (description?.text ?? task?.description ?? origin?.description ?? "").trim();
    if (descriptionText.length > 16000 || (description?.html?.length ?? 0) > 120000) {
      setError("Reduza o tamanho da descrição da tarefa antes de salvar.");
      return;
    }
    const stamp = due
      ? zonedWallClockToUtc(due.slice(0, 10), due.slice(11, 16), timezone)
      : null;
    if (needsDue && !due) {
      setError("Defina a data e a hora do prazo para programar a tarefa.");
      return;
    }
    if (due && !stamp) {
      setError("Confira o prazo informado.");
      return;
    }
    const option = recurrenceOptions.find(item => item.value === frequency);
    const start=planning.start?zonedWallClockToUtc(planning.start.slice(0,10),planning.start.slice(11,16),timezone):null;
    if(planning.start&&(!start||stamp&&start>stamp)){setError("Confira o início e o prazo da tarefa.");return;}
    if(frequency==="weekdays"&&!weekdays.length){setError("Escolha os dias da semana.");return;}
    const recurrence = frequency==="weekdays"?{weekdays,frequency:"days" as const,interval:1,leadDays}:option ? { frequency: option.frequency, interval: option.interval, leadDays } :
      { frequency: "days" as const, interval, leadDays };
    setBusy(true);
    setWorking(true);
    setError("");
    try {
      if (!key.current) key.current = crypto.randomUUID();
      const result = await request<{ task: Task }>(
        task ? "/api/tasks/" + encodeURIComponent(task.id) : "/api/tasks",
        task ? "PATCH" : "POST",
        taskPayload(queue.files, {
          title: title.trim(),
          priority:planning.priority,favorite:planning.favorite,pinned:planning.pinned,estimateMinutes:planning.estimateMinutes,tags:planning.tags,
          startAt:start?.toISOString()??null,reminders:planning.reminders,
          ...(JSON.stringify(task?.dependencyIds??[])!==JSON.stringify(planning.dependencyIds)?{dependencyIds:planning.dependencyIds}:{}),
          ...(listId !== (task?.listId || "") ? { listId: listId || null } : {}),
          description: descriptionText,
          ...(description ? { descriptionHtml: description.html } : {}),
          assigneeId: assignee,
          coassigneeIds: otherAssignees,
          participantIds: people.filter(id => id !== assignee && !otherAssignees.includes(id)),
          ...(!series && frequency ? { recurrence } : {}),
          ...(series && changeSeries ? { seriesUpdate: { ...recurrence, active, copySettings, revision: series.revision } } : {}),
          dueAt: stamp?.toISOString() || null,
          reminderMinutes: stamp && reminder !== "" ? Number(reminder) : null,
          links: links.map(({ kind, id }) => ({ kind, id })),
          ...(task ? { revision: task.revision } : { requestId: key.current }),
        }),
      );
      onSave(result.task);
    } catch (e) {
      setStale(e instanceof RequestError && e.status === 409);
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setWorking(false);
    }
  }
  return (
    <form className={s.form} data-editor={task ? "" : undefined} onSubmit={save} onPasteCapture={queue.onPasteCapture}>
      <div className={s.editorFields}>
        {task && (
          <h3 className={s.editorSectionTitle}>
            <span><ListTodo size={16} aria-hidden /></span> Dados da tarefa
          </h3>
        )}
        <label>
          Título da tarefa
          <input
            autoFocus
            maxLength={250}
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ex.: Revisar a proposta com o cliente"
          />
        </label>
        <TaskListPicker label="Minha lista" value={listId} onChange={setListId} inherited={!!task?.parentId}/>
        <div className="grid gap-1.5">
          <span className="text-sm font-medium">Descrição</span>
          <TaskRichEditor
            label="Descrição"
            placeholder="O que precisa ser feito?"
            initialText={task?.description ?? origin?.description}
            initialHtml={task?.descriptionHtml}
            onChange={setDescription}
          />
        </div>
        <PendingFiles queue={queue} />
      </div>
      <div className={s.editorSide}>
        <div className={s.editorPlanning}>
          {task && (
            <h3 className={s.editorSectionTitle}>
              <span><CalendarClock size={16} aria-hidden /></span> Planejamento
            </h3>
          )}
          <label>
            Responsável
            <select
              aria-label="Responsável"
              value={assignee}
              onChange={(e) => setAssignee(e.target.value)}
              required
            >
              {team.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          {otherMembers.length > 0 && <details className={s.participants} open={otherAssignees.length > 0 || undefined}>
            <summary>Outros responsáveis{otherAssignees.length ? " (" + otherAssignees.length + ")" : ""}</summary>
            <div>
              {otherMembers.map(member => <label key={member.id}>
                <input type="checkbox" checked={otherAssignees.includes(member.id)}
                  onChange={event => setAdditional(ids => event.target.checked
                    ? [...ids, member.id] : ids.filter(id => id !== member.id))}/>
                {member.name}
              </label>)}
            </div>
          </details>}
          <div className={`${s.formGrid} items-start`}>
            <label>
              Prazo
              <input
                aria-label="Prazo"
                aria-describedby={dueHint}
                type="datetime-local"
                required={needsDue}
                value={due}
                onChange={(e) => setDue(e.target.value)}
              />
              <small id={dueHint}>
                {needsDue && !due ? "Informe a data e a hora para programar a tarefa." : "Fuso horário · " + timezone}
              </small>
            </label>
            <label>
              Lembrete
              <select
                aria-label="Lembrete"
                value={custom ? "custom" : reminder}
                onChange={(e) => {
                  setCustom(e.target.value === "custom");
                  setReminder(e.target.value === "custom" ? "" : e.target.value);
                }}
              >
                <option value="">Sem lembrete</option>
                {[
                  [0, "No horário"],
                  [5, "5 minutos antes"],
                  [15, "15 minutos antes"],
                  [30, "30 minutos antes"],
                  [60, "1 hora antes"],
                  [1440, "1 dia antes"],
                ].map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
                <option value="custom">Personalizado…</option>
              </select>
            </label>
          </div>
          {custom && (
            <label>
              Minutos de antecedência
              <input
                required
                type="number"
                min={0}
                max={525600}
                value={reminder}
                onChange={(e) => setReminder(e.target.value)}
              />
            </label>
          )}
          <PlanningEditor task={task} data={planning} set={setPlanning}/>
          {!task?.parentId && (!series || series.canManage) && <details className={s.participants} open={series ? changeSeries || undefined : !!frequency || undefined}>
            <summary><Repeat2 size={16} aria-hidden/> Recorrência{series ? (series.active ? " ativa" : " pausada") : ""}</summary>
            {series && <div>
              {series.active && <small>Próxima criação em {dateTime(series.nextCreate, timezone)}.</small>}
              <label><input type="checkbox" checked={changeSeries} onChange={e => setChangeSeries(e.target.checked)}/> Editar série</label>
            </div>}
            {(!series || changeSeries) && <div><section className="grid gap-3">
              <div className={s.formGrid}>
                <label>Frequência
                  <select value={frequency} onChange={e => setFrequency(e.target.value)} required={!!series}>
                    {!series && <option value="">Não repetir</option>}
                    {recurrenceOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                    <option value="weekdays">Dias da semana</option>
                    <option value="custom">A cada quantos dias</option>
                  </select>
                </label>
                {frequency && <label>Dias antes do prazo para criar
                  <input type="number" required min={0} max={365} value={leadDays} onChange={e => setLeadDays(e.target.valueAsNumber)}/>
                </label>}
              </div>
              {frequency==="weekdays"&&<div className="flex flex-wrap gap-3">{["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"].map((label,i)=><label key={label}><input type="checkbox" checked={weekdays.includes(i)} onChange={e=>setWeekdays(e.target.checked?[...weekdays,i].sort():weekdays.filter(x=>x!==i))}/>{label}</label>)}</div>}
              {frequency === "custom" && <label>Intervalo em dias
                <input type="number" required min={1} max={365} value={interval} onChange={e => setIntervalDays(e.target.valueAsNumber)}/>
              </label>}
              {series ? <>
                <label><input type="checkbox" checked={active} onChange={e => setActive(e.target.checked)}/> Manter geração automática ativa</label>
                <label><input type="checkbox" checked={copySettings} onChange={e => setCopySettings(e.target.checked)}/> Usar os dados desta tarefa nas futuras ocorrências</label>
              </> : frequency && <small>A primeira tarefa fica disponível ao salvar. As próximas usam a antecedência, os responsáveis e o lembrete definidos aqui.</small>}
            </section></div>}
          </details>}
          <details className={s.participants}>
            <summary>
              <UsersRound size={16} aria-hidden /> Compartilhar com a equipe
              {people.filter((p) => p !== assignee).length > 0 &&
                " (" + people.filter((p) => p !== assignee).length + ")"}
            </summary>
            <div>
              {team.members
                .filter(
                  (m) =>
                    m.id !== assignee && !otherAssignees.includes(m.id) && m.id !== (task?.creatorId || team.current),
                )
                .map((m) => (
                  <label key={m.id}>
                    <input
                      type="checkbox"
                      checked={people.includes(m.id)}
                      onChange={(e) =>
                        setPeople((v) =>
                          e.target.checked
                            ? [...v, m.id]
                            : v.filter((id) => id !== m.id),
                        )
                      }
                    />
                    {m.name}
                  </label>
                ))}
              {!team.members.some(
                (m) =>
                  m.id !== assignee && !otherAssignees.includes(m.id) && m.id !== (task?.creatorId || team.current),
              ) && <small>O responsável e o criador já têm acesso.</small>}
            </div>
          </details>
        </div>
        <LinkPicker
          links={links}
          add={(l) =>
            setLinks((v) => (v.some((x) => sameLink(x, l)) ? v : [...v, l]))
          }
          remove={(l) => setLinks((v) => v.filter((x) => !sameLink(x, l)))}
        />
      </div>
      {error && (
        <p className={s.alert} role="alert">
          {error}{" "}
          {stale && (
            <button type="button" onClick={onReload}>
              Carregar versão atual
            </button>
          )}
        </p>
      )}
      <footer className={s.formFooter}>
        {onDelete && (
          <Button type="button" variant="ghost" className={s.deleteForm} onClick={onDelete} disabled={busy}>
            <Trash2 size={16} aria-hidden /> Excluir tarefa
          </Button>
        )}
        <div className={s.formActions}>
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={busy}
          >
            Cancelar
          </Button>
          <Button type="submit" disabled={busy || !title.trim()}>
            {busy ? "Salvando…" : task ? "Salvar alterações" : "Criar tarefa"}
          </Button>
        </div>
      </footer>
    </form>
  );
}
