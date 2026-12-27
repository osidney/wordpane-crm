"use client";

import Link from "next/link";
import { ArrowLeftRight, GripVertical, ListPlus, FolderKanban } from "lucide-react";
import { useActionState, useState, useTransition } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { RecordStatus } from "@/components/ui/record-status";
import type { ProjectTask as Task } from "@/server/projects/service";
import { ProjectTaskFacts } from "./task-facts";
import styles from "./projects.module.css";
import { moveTaskBetweenStages, projectAction } from "./actions";

type Milestone = { id: string; title: string; due: string | null; done: boolean };

function StageActions({ project, title, stage, create, edit }: {
  project: string; title: string; stage: Milestone | null; create: boolean; edit: boolean;
}) {
  const [state, submit, pending] = useActionState(projectAction, {});
  return <>
    <div className="flex flex-wrap items-center gap-2">
      {create && <Link className={buttonVariants({ variant: "outline", size: "sm" })}
        href={"/tarefas?" + new URLSearchParams({ nova: "1", tipo: stage ? "projectMilestone" : "project",
          origem: stage?.id ?? project, titulo: stage ? title : "Tarefa · " + title })}>
        <ListPlus size={14} aria-hidden /> Criar tarefa
      </Link>}
      {edit && stage && <form action={submit}>
        <input type="hidden" name="op" value="milestoneState" />
        <input type="hidden" name="project" value={project} />
        <input type="hidden" name="milestone" value={stage.id} />
        <input type="hidden" name="done" value={stage.done ? "no" : "yes"} />
        <Button size="sm" variant="outline" disabled={pending}>
          {pending ? "Salvando…" : stage.done ? "Reabrir etapa" : "Concluir etapa"}
        </Button>
      </form>}
    </div>
    {state.error && <p className={styles.stageFeedback+" text-xs text-danger-text"} role="alert">{state.error}</p>}
    {state.notice && <p className={styles.stageFeedback+" text-xs text-brand-text"} role="status">{state.notice}</p>}
  </>;
}

export function ProjectStages({ project, title, milestones, tasks, timezone, agenda, board, create, edit, showTasks }: {
  project: string; title: string; milestones: Milestone[]; tasks: Task[]; timezone: string;
  agenda: boolean; board: boolean; create: boolean; edit: boolean; showTasks: boolean;
}) {
  const [selected, setSelected] = useState<Task | null>(null);
  const [target, setTarget] = useState("");
  const [dragged, setDragged] = useState<Task | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [message, setMessage] = useState<{ notice?: string; error?: string }>({});
  const [pending, startTransition] = useTransition();
  const canMove = edit && create && milestones.length > 0;
  const buckets = new Map<string, Task[]>();
  for (const task of tasks) {
    const key = task.milestone ?? "";
    const bucket = buckets.get(key) ?? [];
    bucket.push(task);
    buckets.set(key, bucket);
  }
  const columns = [...milestones, ...(showTasks && (buckets.has("") || board) ? [null] : [])];

  function move(task: Task, destination: string | null) {
    if (!canMove || !task.canManage || pending || destination === task.milestone) return;
    setMessage({});
    startTransition(async () => {
      try {
        const result = await moveTaskBetweenStages({ project, task: task.id, milestone: destination, revision: task.revision });
        setMessage(result);
        if (result.notice) setSelected(null);
      } catch {
        setMessage({ error: "Não foi possível mover a tarefa. Atualize o projeto e tente novamente." });
      }
    });
  }

  return <>
    {board && canMove && <p className="text-sm text-text-2">Arraste pelo ícone do cartão ou use Mover tarefa.</p>}
    {!milestones.length && <p className="text-sm text-text-2">{edit ? "Adicione uma etapa ou aplique um modelo para organizar as tarefas." : "Nenhuma etapa cadastrada."}</p>}
    {!selected && (message.error || message.notice) && <p role={message.error ? "alert" : "status"}
      className={"text-sm " + (message.error ? "text-danger-text" : "text-brand-text")}>{message.error ?? message.notice}</p>}
    <div className={board ? "grid min-w-0 gap-3 sm:auto-cols-[minmax(16rem,1fr)] sm:grid-flow-col sm:overflow-x-auto sm:pb-2" : "grid min-w-0 gap-3"}>
      {columns.map(stage => {
        const key = stage?.id ?? "";
        const items = buckets.get(key) ?? [];
        const droppable = board && dragged !== null && dragged.milestone !== (stage?.id ?? null) && !pending;
        return <article key={key} id={stage ? "etapa-" + key : "sem-etapa"} aria-label={stage?.title ?? "Sem etapa"}
          className={styles.stage+" flex min-w-0 flex-col overflow-hidden border"+(over === key && droppable ? " border-primary" : "")}
          data-board={board} data-completed={stage?.done} data-drop={over === key && droppable}
          onDragOver={event => {
            if (!droppable) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = "move";
            if (over !== key) setOver(key);
          }}
          onDragLeave={event => {
            if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
              if (over === key) setOver(null);
            }
          }}
          onDrop={event => {
            if (!droppable) return;
            event.preventDefault();
            if (dragged) move(dragged, stage?.id ?? null);
            setDragged(null);
            setOver(null);
          }}>
          <header className={styles.stageHeader+" grid min-w-0 gap-2 border-b px-3 py-3"}>
            <div className="flex min-w-0 items-start gap-2.5">
              <span className={styles.leadingIcon}><FolderKanban size={16} aria-hidden/></span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-start gap-2">
                  <h3 className="min-w-0 break-words font-semibold">{stage?.title ?? "Sem etapa"}</h3>
                  {stage && <RecordStatus tone={stage.done ? "active" : "neutral"}>{stage.done ? "Concluída" : "Em aberto"}</RecordStatus>}
                </div>
                <p className="mt-1 text-xs text-text-2">
                  {stage?.due ? <time dateTime={stage.due}>{stage.due.split("-").reverse().join("/")}</time> : stage ? "Sem prazo da etapa" : null}
                  {agenda && stage?.due && !stage.done && <Link className="ml-2 text-brand-text underline"
                    href={"/agenda?vista=dia&tipo=project&data="+stage.due+"#project-"+stage.id}>Ver na Agenda</Link>}
                  {stage && showTasks && " · "}{showTasks && (items.length === 1 ? "1 tarefa" : items.length + " tarefas")}
                </p>
              </div>
            </div>
            <StageActions project={project} title={stage?.title ?? title} stage={stage} create={create} edit={edit} />
          </header>
          {showTasks && (items.length ? <ul className={styles.stageTasks}>
            {items.map(task => {
              const movable = canMove && task.canManage;
              return <li key={task.id} className={styles.stageTask+" flex min-w-0 items-start gap-2 px-3 py-3 " +
                (dragged?.id === task.id ? "opacity-60" : "")}>
                {movable && board && <span
                  draggable={!pending}
                  title="Arrastar tarefa"
                  className="mt-0.5 shrink-0 cursor-grab text-text-3 active:cursor-grabbing"
                  onDragStart={event => {
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/plain", task.id);
                    setDragged(task);
                  }}
                  onDragEnd={() => { setDragged(null); setOver(null); }}>
                  <GripVertical size={16} aria-hidden />
                </span>}
                <div className="min-w-0 flex-1 space-y-1">
                  <Link className="block break-words text-sm font-medium hover:underline" href={"/tarefas/" + task.id}>{task.title}</Link>
                  <ProjectTaskFacts due={task.due} assignees={task.assignees} timezone={timezone}/>
                  {task.status === "done" && <RecordStatus tone="active">Concluída</RecordStatus>}
                </div>
                {movable && <Button size="icon" variant="ghost" className="size-8 shrink-0"
                  title="Mover tarefa" aria-label={"Mover tarefa " + task.title} disabled={pending} onClick={() => {
                    setMessage({});
                    setTarget(task.milestone ?? "");
                    setSelected(task);
                  }}><ArrowLeftRight size={15} aria-hidden /></Button>}
              </li>;
            })}
          </ul> : <p className="px-3 py-4 text-sm text-text-2">Nenhuma tarefa nesta etapa.</p>)}
        </article>;
      })}
    </div>
    {selected && <CrmDialog title="Mover tarefa" description={selected.title} icon={ArrowLeftRight}
      busy={pending} onClose={() => { setSelected(null); setMessage({}); }} footer={
        <Button type="submit" form="move-project-task" disabled={pending || (selected.milestone ?? "") === target}>
          {pending ? "Movendo…" : "Mover tarefa"}
        </Button>}>
      <form id="move-project-task" onSubmit={event => { event.preventDefault(); move(selected, target || null); }}>
        <label className="grid gap-2 text-sm font-medium">Etapa de destino
          <select className="min-h-10 w-full rounded-xl border border-border-strong bg-background px-3"
            value={target} onChange={event => setTarget(event.target.value)} disabled={pending}>
            <option value="">Sem etapa</option>
            {milestones.map(stage => <option key={stage.id} value={stage.id}>{stage.title}</option>)}
          </select>
        </label>
        {message.error && <p className="mt-2 text-sm text-danger-text" role="alert">{message.error}</p>}
      </form>
    </CrmDialog>}
  </>;
}
