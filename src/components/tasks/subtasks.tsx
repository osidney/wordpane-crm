"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Bell, Check, ChevronRight, ListTree, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useData } from "@/components/prospecting/common";
import { zonedWallClockToUtc } from "@/lib/time/slots";
import type { TeamDirectory } from "@/lib/work-queue";
import { dateTime, request, type Task } from "./model";
import s from "./tasks.module.css";
import styles from "./subtasks.module.css";

type Props = { task: Task; team: TeamDirectory; timezone: string; onUpdated: () => void };
export function Subtasks({ task, team, timezone, onUpdated }: Props) {
  const [version, setVersion] = useState(0);
  const { data, error: loadError } = useData<{ items: Task[] }>(`/api/tasks/${task.id}/subtasks`, version);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef("");
  const [due, setDue] = useState("");
  const rows = data?.items ?? [];
  const completed = rows.filter(row => row.status === "done").length;
  const manage = task.creatorId === team.current || task.assigneeId === team.current;

  async function change(fn: () => Promise<unknown>) {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await fn();
      onUpdated();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setVersion(v => v + 1);
      setBusy(false);
    }
  }
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const values = new FormData(e.currentTarget);
    await change(async () => {
      const stamp = due ? zonedWallClockToUtc(due.slice(0,10),due.slice(11,16),timezone) : null;
      if (due && !stamp) throw Error("Confira a data e a hora da subtarefa.");
      const reminder = values.get("reminder");
      await request("/api/tasks", "POST", {
        title: values.get("title"), assigneeId: values.get("assignee"), parentId: task.id,
        dueAt: stamp?.toISOString() ?? null, reminderMinutes: stamp && reminder ? Number(reminder) : null,
        requestId: requestId.current,
      });
      setAdding(false);
    });
  }
  return (
    <section className={s.section} aria-label="Subtarefas">
      <div className={s.subhead}>
        <h3><ListTree size={17} aria-hidden /> Subtarefas {rows.length > 0 && <small>{completed}/{rows.length}</small>}</h3>
        {manage && !adding && task.status === "open" &&
          <Button variant="outline" size="sm" onClick={() => {requestId.current = crypto.randomUUID(); setDue(""); setAdding(true); setError("");}}>
            <Plus size={14}/> Adicionar subtarefa
          </Button>}
      </div>
      {(error || loadError) && <p role="alert">{error || loadError}</p>}
      {rows.length > 0 && <progress className={styles.progress} value={completed} max={rows.length} aria-label="Subtarefas concluídas"/>}
      {rows.map(row => {
        const canToggle = manage || row.creatorId === team.current || row.assigneeId === team.current;
        const done = row.status === "done";
        return <div className={styles.row} key={row.id}>
          <button type="button" className={styles.check} role="checkbox" aria-checked={done} aria-label={`Concluir subtarefa ${row.title}`}
            disabled={busy || !canToggle} onClick={() => void change(() => request("/api/tasks/"+row.id,"PATCH",{revision:row.revision,status:done?"open":"done"}))}>
            {done && <Check size={14}/>}
          </button>
          <Link className={styles.link} href={`/tarefas/${row.id}`}>
            <span><strong>{row.title}</strong>
              <small>{team.members.find(m=>m.id===row.assigneeId)?.name ?? "Sem responsável"}
                {row.dueAt && " · "+dateTime(row.dueAt,timezone)}
                {row.reminderMinutes !== null && <span className={styles.reminder}><Bell size={12}/>{row.reminderMinutes === 0 ? "No horário" : row.reminderMinutes+" min antes"}</span>}
              </small>
            </span>
            <ChevronRight size={16}/>
          </Link>
        </div>;
      })}
      {data && !rows.length && !adding && <p className={s.sectionEmpty}>Esta tarefa ainda não tem subtarefas.</p>}
      {adding && <form className={s.form+" "+styles.form} onSubmit={create}>
        <label>Título da subtarefa<input name="title" maxLength={250} required autoFocus /></label>
        <div className={s.formGrid}>
          <label>Responsável<select name="assignee" defaultValue={task.assigneeId || team.current}>{team.members.map(m=><option value={m.id} key={m.id}>{m.name}</option>)}</select></label>
          <label>Prazo da subtarefa<input type="datetime-local" name="due" value={due} onChange={e=>setDue(e.target.value)} /></label>
          <label>Lembrar o responsável<select name="reminder" disabled={!due} defaultValue="">
            <option value="">Sem lembrete</option><option value="0">No horário</option><option value="5">5 minutos antes</option>
            <option value="15">15 minutos antes</option><option value="30">30 minutos antes</option><option value="60">1 hora antes</option><option value="1440">1 dia antes</option>
          </select></label>
        </div>
        <div className={styles.actions}><Button type="button" variant="ghost" disabled={busy} onClick={()=>setAdding(false)}>Cancelar</Button>
          <Button size="sm" disabled={busy} type="submit">Salvar subtarefa</Button></div>
      </form>}
    </section>
  );
}
