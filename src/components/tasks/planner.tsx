"use client";
import { useRef, useState, useEffect } from "react";
import {
  CalendarPlus,
  ChartNoAxesCombined,
  Mic,
  Plus,
  Sparkles,
  Square,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { request, type Task, type ResolvedLink, taskAssignees } from "./model";
import { levels, quickParse } from "@/lib/task-workspace";
import { dayIsoInTz, zonedWallClockToUtc } from "@/lib/time/slots";
import s from "./productivity.module.css";

type Props = {
  items: Task[];
  names: Map<string, string>;
  today: string;
  timezone: string;
  listId: string;
  onCreated: (tasks: Task[]) => void;
  update: () => void;
  canAI: boolean;
  canWrite: boolean;
  day: string;
  close: () => void;
  open: (id: string) => void;
};
type Idea = {
  title: string;
  priority: number;
  day: string;
  clock: string;
  reminder?: number | null;
  parentId?: string;
  contact?: ResolvedLink;
  requestId: string;
};
type Answer = { summary: string; suggestions: Idea[] };

export function report(
  tasks: Task[],
  names: Map<string, string>,
  today: string,
  tz: string,
) {
  const rows = new Map<
    string,
    {
      name: string;
      open: number;
      done: number;
      late: number;
      estimated: number;
      spent: number;
      minutesToday: number;
    }
  >();
  for (const task of tasks) {
    const ids = taskAssignees(task);
    for (const id of ids.length ? ids : [""]) {
      const row = rows.get(id) ?? {
        name: names.get(id) || "Sem responsável",
        open: 0,
        done: 0,
        late: 0,
        estimated: 0,
        spent: 0,
        minutesToday: 0,
      };
      const due = task.dueAt && dayIsoInTz(new Date(task.dueAt), tz);
      if (task.status === "done") row.done++;
      else {
        row.open++;
        if (due && due < today) row.late++;
        if (due && due <= today) row.minutesToday += task.estimateMinutes ?? 0;
      }
      row.estimated += task.estimateMinutes ?? 0;
      row.spent += task.spentSeconds ?? 0;
      rows.set(id, row);
    }
  }
  return [...rows.values()].sort(
    (a, b) => b.minutesToday - a.minutesToday || b.open - a.open,
  );
}
export function Insights({
  items,
  names,
  today,
  timezone,
  open,
}: Pick<Props, "items" | "names" | "today" | "timezone" | "open">) {
  const [shown, set] = useState(false);
  const [member, filter] = useState("");
  const tasks = items.filter(
    (t) => !member || taskAssignees(t).includes(member),
  );
  const rows = report(tasks, names, today, timezone);
  const risk = tasks.filter(
    (t) =>
      t.status === "open" &&
      (t.blocked ||
        (t.dueAt &&
          new Date(t.dueAt).getTime() - Date.now() <
            (t.estimateMinutes ?? 0) * 60000)),
  );
  const free = rows.filter((r) => r.minutesToday < 480).at(-1);
  return (
    <>
      <Button
        data-compact-action
        aria-label="Produtividade"
        title="Produtividade"
        size="sm"
        variant="outline"
        onClick={() => set(true)}
      >
        <ChartNoAxesCombined size={16} />
        <span>Produtividade</span>
      </Button>
      {shown && (
        <CrmDialog
          title="Produtividade"
          icon={ChartNoAxesCombined}
          onClose={() => set(false)}
          wide
        >
          <div className={s.stack}>
            <p>
              Pendentes e concluídas no escopo e na lista atuais. Uma tarefa
              compartilhada conta para cada responsável. Horas registradas são
              da tarefa.
            </p>
            <label>
              Responsável
              <select value={member} onChange={(e) => filter(e.target.value)}>
                <option value="">Todos os responsáveis</option>
                {[...names].map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            {rows.length === 0 && <p>Nenhuma tarefa disponível.</p>}
            {rows.map((r, i) => (
              <article className={s.box} key={i}>
                <strong>
                  {r.name} · {r.done} de {r.done + r.open} concluídas
                </strong>
                <progress
                  value={r.done}
                  max={r.done + r.open}
                  aria-label={"Conclusão de " + r.name}
                />
                <small>
                  {r.open} pendentes · {r.late} de dias anteriores ·{" "}
                  {r.estimated} min estimados · {Math.round(r.spent / 60)} min
                  registrados
                </small>
                <p>
                  {r.minutesToday} min previstos até hoje
                  {r.minutesToday > 480 && " · Acima de 8 h"}
                </p>
              </article>
            ))}
            {rows.some((r) => r.minutesToday > 480) && free && (
              <p>
                Revise a distribuição com {free.name}, que possui uma carga
                estimada menor. Considere tarefas sem estimativa antes de
                delegar.
              </p>
            )}
            <strong>Em risco ou bloqueadas ({risk.length})</strong>
            {risk.map((t) => (
              <button key={t.id} className={s.link} onClick={() => open(t.id)}>
                {t.title} · {t.blocked ? "Dependência" : "Prazo insuficiente"}
              </button>
            ))}
          </div>
        </CrmDialog>
      )}
    </>
  );
}

export function Planner({
  items,
  names,
  today,
  timezone,
  listId,
  onCreated,
  update,
  canAI,
  day,
  close,
  open,
}: Props) {
  const [text, setText] = useState(""),
    [target, setTarget] = useState(""),
    [summary, setSummary] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [recording, record] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  useEffect(
    () => () => {
      const r = recorder.current;
      if (r) {
        r.onstop = null;
        r.stream.getTracks().forEach((t) => t.stop());
      }
    },
    [],
  );
  const mine = items
    .filter((t) => t.status === "open")
    .sort(
      (a, b) =>
        Number(b.blocked) - Number(a.blocked) ||
        (a.dueAt || "z").localeCompare(b.dueAt || "z") ||
        (b.priority ?? 0) - (a.priority ?? 0),
    );
  const change = (i: number, fields: Partial<Idea>) =>
    setIdeas((prev) =>
      prev.map((d, index) => (index === i ? { ...d, ...fields } : d)),
    );
  async function attempt(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível concluir.");
    } finally {
      setBusy(false);
    }
  }
  async function parse() {
    const draft = quickParse(text, today, timezone);
    if (!draft.title) throw Error("Descreva a tarefa antes de continuar.");
    let contact: ResolvedLink | undefined;
    if (draft.contact) {
      const contacts = await request<{ items: ResolvedLink[] }>(
        "/api/tasks/links?kind=contact&q=" + encodeURIComponent(draft.contact),
      ).catch(() => null);
      if (contacts?.items.length === 1) contact = contacts.items[0];
    }
    setSummary("");
    setIdeas([
      {
        ...draft,
        contact,
        day: draft.day || day,
        clock: draft.clock || (day ? "09:00" : ""),
        requestId: crypto.randomUUID(),
      },
    ]);
  }
  async function ask(kind: "capture" | "plan" | "breakdown") {
    const data = await request<Answer>(
      "/api/tasks/assistant",
      "POST",
      kind === "capture"
        ? { kind, text }
        : kind === "plan"
          ? { kind }
          : { kind, id: target },
    );
    setSummary(data.summary);
    setIdeas(
      kind === "plan"
        ? []
        : data.suggestions.map((i) => ({
            ...i,
            requestId: crypto.randomUUID(),
            parentId: kind === "breakdown" ? target : undefined,
          })),
    );
  }
  async function transcribe(blob: Blob) {
    const form = new FormData();
    form.append("audio", blob, "tarefa.webm");
    const result = await request<{ text: string }>(
      "/api/tasks/assistant",
      "POST",
      form,
    );
    setText(result.text);
  }
  async function microphone() {
    if (recording) {
      recorder.current?.stop();
      return;
    }
    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    )
      throw Error("Use a opção de anexar um áudio neste navegador.");
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    try {
      const r = new MediaRecorder(stream),
        parts: Blob[] = [];
      recorder.current = r;
      r.ondataavailable = (e) => parts.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        record(false);
        void attempt(() => transcribe(new Blob(parts, { type: r.mimeType })));
      };
      r.start();
      record(true);
      setTimeout(() => {
        if (r.state === "recording") r.stop();
      }, 90000);
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop());
      throw e;
    }
  }
  async function save() {
    const created: Task[] = [];
    try {
      for (const d of ideas) {
        const due = d.day
          ? zonedWallClockToUtc(d.day, d.clock || "09:00", timezone)
          : null;
        if ((d.day && !due) || (!d.day && (d.clock || d.reminder != null)))
          throw Error("Confira o dia do prazo e do lembrete.");
        const { task } = await request<{ task: Task }>("/api/tasks", "POST", {
          title: d.title.trim(),
          priority: d.priority,
          requestId: d.requestId,
          dueAt: due?.toISOString() ?? null,
          reminderMinutes: d.reminder ?? null,
          listId: listId && listId !== "none" ? listId : null,
          parentId: d.parentId,
          links: d.contact ? [{ id: d.contact.id, kind: "contact" }] : [],
        });
        created.push(task);
        setIdeas((prev) => prev.filter((x) => x.requestId !== d.requestId));
      }
    } finally {
      if (created.length) {
        onCreated(created);
        update();
      }
    }
    close();
  }
  return (
    <CrmDialog
      icon={CalendarPlus}
      title={day ? "Adicionar à agenda de tarefas" : "Planejar e criar"}
      onClose={close}
      busy={busy}
      footer={
        <>
          <Button variant="outline" onClick={close} disabled={busy}>
            Fechar
          </Button>
          {ideas.length > 0 && (
            <Button
              onClick={() => void attempt(save)}
              disabled={busy || ideas.some((i) => !i.title.trim())}
            >
              Criar {ideas.length === 1 ? "tarefa" : ideas.length + " tarefas"}
            </Button>
          )}
        </>
      }
    >
      <div className={s.stack}>
        {!ideas.length && (
          <>
            <label>
              Descreva uma tarefa ou cole uma mensagem
              <textarea
                data-dialog-autofocus
                rows={3}
                maxLength={6000}
                placeholder="Ligar para o Rafael amanhã às 14h, prioridade alta, lembrar 30 minutos antes"
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </label>
            <div className={s.row}>
              <Button
                disabled={busy || !text.trim() || recording}
                onClick={() => void attempt(parse)}
              >
                <Plus size={16} />
                Preparar tarefa
              </Button>
              {canAI && (
                <Button
                  variant="outline"
                  disabled={busy || !text.trim() || recording}
                  onClick={() => void attempt(() => ask("capture"))}
                >
                  <Sparkles size={16} />
                  Extrair com IA
                </Button>
              )}
            </div>
            {canAI && (
              <details>
                <summary>Áudio e assistente de IA</summary>
                <div className={s.stack}>
                  <small>
                    Somente ao solicitar, o CRM envia ao provedor configurado o
                    áudio, o texto ou as tarefas necessárias à análise. Revise
                    antes de salvar.
                  </small>
                  <div className={s.row}>
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => void attempt(microphone)}
                    >
                      {recording ? <Square size={15} /> : <Mic size={15} />}
                      {recording
                        ? "Parar e transcrever"
                        : "Gravar e transcrever"}
                    </Button>
                    <label>
                      Transcrever arquivo
                      <input
                        type="file"
                        accept="audio/*"
                        disabled={busy || recording}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void attempt(() => transcribe(file));
                          e.target.value = "";
                        }}
                      />
                    </label>
                  </div>
                  <label>
                    Tarefa para resumir e dividir
                    <select
                      value={target}
                      onChange={(e) => setTarget(e.target.value)}
                    >
                      <option value="">Selecionar tarefa</option>
                      {mine
                        .filter((t) => !t.parentId)
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.title}
                          </option>
                        ))}
                    </select>
                  </label>
                  <div className={s.row}>
                    <Button
                      variant="outline"
                      disabled={busy || !target || recording}
                      onClick={() => void attempt(() => ask("breakdown"))}
                    >
                      Resumir e sugerir subtarefas
                    </Button>
                    <Button
                      variant="outline"
                      disabled={busy || recording}
                      onClick={() => void attempt(() => ask("plan"))}
                    >
                      Planejar meu dia com IA
                    </Button>
                  </div>
                </div>
              </details>
            )}
          </>
        )}
        {summary && <p className={s.box}>{summary}</p>}
        {ideas.map((d, i) => (
          <div className={s.box} key={d.requestId}>
            <label>
              Título
              <input
                maxLength={250}
                value={d.title}
                onChange={(e) => change(i, { title: e.target.value })}
              />
            </label>
            <div className={s.grid}>
              <label>
                Dia
                <input
                  type="date"
                  value={d.day}
                  onChange={(e) =>
                    change(i, {
                      day: e.target.value,
                      ...(!e.target.value ? { clock: "", reminder: null } : {}),
                    })
                  }
                />
              </label>
              <label>
                Horário
                <input
                  type="time"
                  value={d.clock}
                  onChange={(e) => change(i, { clock: e.target.value })}
                />
              </label>
              <label>
                Prioridade
                <select
                  value={d.priority}
                  onChange={(e) =>
                    change(i, { priority: Number(e.target.value) })
                  }
                >
                  {levels.map((v, j) => (
                    <option key={v} value={j}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Lembrete em minutos
                <input
                  type="number"
                  min={0}
                  value={d.reminder ?? ""}
                  onChange={(e) =>
                    change(i, {
                      reminder: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                />
              </label>
            </div>
            {d.contact && (
              <button
                className={s.link}
                onClick={() => change(i, { contact: undefined })}
              >
                Contato · {d.contact.label} · Remover vínculo
              </button>
            )}
            <button
              className={s.link}
              disabled={busy}
              onClick={() => setIdeas((all) => all.filter((x) => x !== d))}
            >
              Descartar sugestão
            </button>
          </div>
        ))}
        {error && <p role="alert">{error}</p>}
        {!ideas.length && (
          <>
            <strong>Próximas prioridades · {mine.length} pendentes</strong>
            {mine.slice(0, 5).map((t) => (
              <button className={s.link} key={t.id} onClick={() => open(t.id)}>
                {t.title} · {names.get(t.assigneeId ?? "") || "Sem responsável"}
                {t.blocked ? " · Bloqueada" : ""}
              </button>
            ))}
          </>
        )}
      </div>
    </CrmDialog>
  );
}
