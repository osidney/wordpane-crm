"use client";
import { useState, useEffect } from "react";
import {
  type Task,
  type TaskDetail,
  dateTime,
  localInput,
  request,
} from "./model";
import { Button } from "@/components/ui/button";
import { Timer, History, SlidersHorizontal } from "lucide-react";
import form from "./tasks.module.css";
import styles from "./productivity.module.css";
const labels = ["Sem prioridade", "Baixa", "Média", "Alta"];
const changes: Record<string, string> = {
  created: "Criação",
  title: "Título",
  description: "Descrição",
  description_html: "Descrição",
  assignee_id: "Responsável",
  coassignee_ids: "Corresponsáveis",
  participant_ids: "Participantes",
  status: "Situação",
  due_at: "Prazo",
  reminder_minutes: "Lembrete",
  links: "Vínculos",
  priority: "Prioridade",
  start_at: "Início",
  favorite: "Favorita",
  pinned: "Fixação",
  tags: "Etiquetas",
  estimate_minutes: "Estimativa",
  dependency_ids: "Dependências",
  reminders: "Lembretes",
  timer_started_at: "Cronômetro",
  timer_limit: "Pomodoro",
  spent_seconds: "Tempo registrado",
};
export function initialPlanning(task: Task | undefined, tz: string) {
  return {
    priority: task?.priority ?? 0,
    pinned: !!task?.pinned,
    favorite: !!task?.favorite,
    tags: task?.tags ?? [],
    start: localInput(task?.startAt ?? null, tz),
    estimateMinutes: task?.estimateMinutes ?? null,
    dependencyIds: task?.dependencyIds ?? [],
    reminders: task?.reminders ?? [],
  };
}
type Planning = ReturnType<typeof initialPlanning>;
export function PlanningEditor({
  task,
  data,
  set,
}: {
  task?: Task;
  data: Planning;
  set: (v: Planning) => void;
}) {
  const [tag, tagName] = useState(""),
    [color, paint] = useState("#008751"),
    [choices, load] = useState<Task[]>([]),
    [opened, open] = useState(false),
    [failure, fail] = useState(false);
  useEffect(() => {
    if (!opened) return;
    const controller = new AbortController();
    request<{ items: Task[] }>(
      "/api/tasks",
      "GET",
      undefined,
      controller.signal,
    )
      .then((res) => load(res.items))
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => controller.abort();
  }, [opened]);
  const patch = (v: Partial<Planning>) => set({ ...data, ...v });
  return (
    <details
      className={form.participants}
      onToggle={(e) => open(e.currentTarget.open)}
    >
      <summary>
        <SlidersHorizontal size={16} aria-hidden />
        Planejamento e etiquetas
      </summary>
      <div className={form.planning}>
        <div className={styles.grid}>
          <label>
            Início
            <input
              type="datetime-local"
              value={data.start}
              onChange={(e) => patch({ start: e.target.value })}
            />
          </label>
          <label>
            Estimativa em minutos
            <input
              type="number"
              min={1}
              max={525600}
              value={data.estimateMinutes ?? ""}
              onChange={(e) =>
                patch({ estimateMinutes: e.target.valueAsNumber || null })
              }
            />
          </label>
          <label>
            Prioridade
            <select
              value={data.priority}
              onChange={(e) =>
                patch({
                  priority: Number(e.target.value) as Planning["priority"],
                })
              }
            >
              {labels.map((v, i) => (
                <option key={v} value={i}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <div className={form.flags}>
            <label>
              <input
                type="checkbox"
                checked={data.favorite}
                onChange={(e) => patch({ favorite: e.target.checked })}
              />{" "}
              Favorita
            </label>
            <label>
              <input
                type="checkbox"
                checked={data.pinned}
                onChange={(e) => patch({ pinned: e.target.checked })}
              />{" "}
              Fixar
            </label>
          </div>
        </div>
        <label>
          Lembretes adicionais
          <select
            value=""
            disabled={data.reminders.length >= 8}
            onChange={(e) =>
              patch({ reminders: [...data.reminders, Number(e.target.value)] })
            }
          >
            <option value="" disabled>
              Adicionar antecedência
            </option>
            {[0, 5, 15, 30, 60, 120, 240, 720, 1440, 2880, 10080]
              .filter((x) => !data.reminders.includes(x))
              .map((x) => (
                <option key={x} value={x}>
                  {lead(x)}
                </option>
              ))}
          </select>
        </label>
        <div className={form.chips}>
          {data.reminders.map((x) => (
            <button
              type="button"
              aria-label={"Remover lembrete " + lead(x)}
              key={x}
              onClick={() =>
                patch({ reminders: data.reminders.filter((v) => v !== x) })
              }
            >
              {lead(x)} ×
            </button>
          ))}
        </div>
        <div className={form.tagEntry}>
          <label>
            Nova etiqueta
            <input
              maxLength={40}
              value={tag}
              onChange={(e) => tagName(e.target.value)}
            />
          </label>
          <input
            aria-label="Cor da etiqueta"
            type="color"
            value={color}
            onChange={(e) => paint(e.target.value)}
          />
          <Button
            size="sm"
            variant="outline"
            type="button"
            disabled={
              !tag.trim() ||
              data.tags.some((t) => t.name === tag.trim()) ||
              data.tags.length >= 20
            }
            onClick={() => {
              patch({ tags: [...data.tags, { name: tag.trim(), color }] });
              tagName("");
            }}
          >
            Adicionar
          </Button>
        </div>
        <div className={form.chips}>
          {data.tags.map((t, i) => (
            <button
              type="button"
              aria-label={"Remover etiqueta " + t.name}
              key={i}
              onClick={() => patch({ tags: data.tags.filter((x) => x !== t) })}
            >
              <span style={{ background: t.color }} />
              {t.name} ×
            </button>
          ))}
        </div>
        <label>
          Depende de
          <select
            value=""
            disabled={failure || data.dependencyIds.length >= 30}
            onChange={(e) =>
              patch({ dependencyIds: [...data.dependencyIds, e.target.value] })
            }
          >
            <option value="" disabled>
              {failure
                ? "Não foi possível carregar as tarefas"
                : "Escolher tarefa"}
            </option>
            {choices
              .filter(
                (c) =>
                  c.id !== task?.id &&
                  c.id !== task?.parentId &&
                  !data.dependencyIds.includes(c.id) &&
                  c.status === "open",
              )
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
          </select>
        </label>
        <div className={form.chips}>
          {data.dependencyIds.map((id) => (
            <button
              type="button"
              aria-label={
                "Remover dependência " +
                (choices.find((c) => c.id === id)?.title ??
                  "Tarefa indisponível")
              }
              key={id}
              onClick={() =>
                patch({
                  dependencyIds: data.dependencyIds.filter((x) => x !== id),
                })
              }
            >
              {choices.find((c) => c.id === id)?.title ?? "Tarefa indisponível"}{" "}
              ×
            </button>
          ))}
        </div>
      </div>
    </details>
  );
}
function lead(n: number) {
  return !n
    ? "No prazo"
    : (n % 1440 === 0
        ? n / 1440 + " d"
        : n % 60 === 0
          ? n / 60 + " h"
          : n + " min") + " antes";
}
export function clock(s: number) {
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
export function Productivity({
  task,
  events,
  timezone,
  name,
  busy,
  run,
}: {
  task: Task;
  events: TaskDetail["events"];
  timezone: string;
  name: (id: string | null) => string;
  busy: boolean;
  run?: (mode: string) => void;
}) {
  const [now, time] = useState(() => Date.now());
  useEffect(() => {
    if (!task.timerStartedAt) return;
    const t = setInterval(() => time(Date.now()), 1000);
    return () => clearInterval(t);
  }, [task.timerStartedAt]);
  const elapsed = task.timerStartedAt
    ? Math.max(0, Math.floor((now - Date.parse(task.timerStartedAt)) / 1000))
    : 0;
  const spent =
    (task.spentSeconds ?? 0) + Math.min(elapsed, task.timerLimit ?? Infinity);
  return (
    <section className={styles.timer} aria-label="Cronômetro da tarefa">
      <div className={styles.timerHeading}>
        <h3><Timer size={17} aria-hidden /> Cronômetro</h3>
        <strong role="timer" aria-label="Tempo registrado" data-running={!!task.timerStartedAt}>{clock(spent)}</strong>
      </div>
      <div className={styles.row}>
        {task.estimateMinutes && (
          <span>Estimado · {task.estimateMinutes} min</span>
        )}
        {task.timerLimit && (
          <span role="status">
            {elapsed >= task.timerLimit
              ? "Pomodoro concluído · faça uma pausa"
              : "Pomodoro · " + clock(task.timerLimit - elapsed)}
          </span>
        )}
      </div>
      {run && task.status === "open" && (
        <div className={styles.row}>
          {task.timerStartedAt ? (
            <Button size="sm" disabled={busy} onClick={() => run("stop")}>
              Encerrar sessão
            </Button>
          ) : (
            <>
              <Button
                size="sm"
                disabled={busy || task.blocked}
                onClick={() => run("start")}
              >
                Iniciar cronômetro
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={busy || task.blocked}
                onClick={() => run("pomodoro")}
              >
                Pomodoro · 25 min
              </Button>
            </>
          )}
        </div>
      )}
      <div className={styles.row}>
        <strong>{labels[task.priority ?? 0]}</strong>
        {task.favorite && "★ Favorita"} {task.pinned && "Fixada"}{" "}
        {task.tags?.map((t, i) => (
          <span key={i}>
            <span style={{ background: t.color }} />
            {t.name}
          </span>
        ))}
      </div>
      {task.startAt && <p>Início · {dateTime(task.startAt, timezone)}</p>}
      {!!task.reminders?.length && (
        <p>Lembretes adicionais · {task.reminders.map(lead).join(", ")}</p>
      )}
      {!!task.dependencyIds?.length && (
        <p>
          {task.blocked
            ? "Bloqueada por tarefa pendente"
            : "Dependências concluídas"}
        </p>
      )}
      <details>
        <summary>
          <History size={15} />
          Histórico de alterações
        </summary>
        <ol>
          {events?.length ? (
            events.map((e, i) => (
              <li key={i}>
                <strong>
                  {[
                    ...new Set(
                      e.changes.map((c) => changes[c] ?? "Dados da tarefa"),
                    ),
                  ].join(", ")}
                </strong>
                <br />
                {dateTime(e.at, timezone)} ·{" "}
                {e.authorId ? name(e.authorId) : "Sistema"}
              </li>
            ))
          ) : (
            <li>Nenhuma alteração registrada.</li>
          )}
        </ol>
      </details>
    </section>
  );
}
