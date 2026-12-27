"use client";
import { RecordLabels } from "@/components/record-labels";
import { useMobileDialog } from "../ui/use-mobile-dialog";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import { Subtasks } from "./subtasks";
import { TaskListAssignment } from "./task-list-assignment";
import { initials } from "@/lib/utils";
import {
  ArrowUpRight,
  Bell,
  Calendar,
  Check,
  Copy,
  Folder,
  ExternalLink,
  FileText,
  Link2,
  ListTodo,
  LockKeyhole,
  MessageSquare,
  Paperclip,
  Pencil,
  RotateCcw,
  UserRound,
  UsersRound,
  ArrowLeft,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChatAgenda } from "@/components/inbox/chat-agenda";
import type { TeamDirectory } from "@/lib/work-queue";
import { useData } from "@/components/prospecting/common";
import { TaskCharge } from "./task-charge";
import { DeleteTaskDialog } from "./delete-task-dialog";
import { Productivity } from "./productivity";
import { taskFileError, taskFileTypes } from "@/lib/task-files";
import { TaskAttachmentDialog } from "./attachment-preview";
import { SavedTaskFile, PendingFiles, clipboardFiles, taskPayload, useTaskFiles } from "./task-files";
import { clearNewTask, newTaskKey } from "./new-task-draft";
import { TaskForm } from "./task-form";
import {
  dateTime,
  linkKinds,
  request,
  sameLink,
  type DraftOrigin,
  taskAssignees,
  type Task,
  type TaskDetail,
  type TaskLink,
} from "./model";
import { TaskRichEditor, TaskRichText, type TaskEditorHandle, type TaskEditorValue } from "./task-rich-editor";
import s from "./tasks.module.css";

type Props = {
  id: string | null;
  initialListId?: string;
  team: TeamDirectory;
  timezone: string;
  origin: DraftOrigin | null;
  canBook: boolean;
  canCharge: boolean;
  canDelete?: boolean;
  onDeleted?: () => void;
  onClose: () => void;
  onCreated: (id: string, listId?: string | null) => void;
  onUpdated: () => void;
};
export function TaskDialog({
  id,
  initialListId,
  team,
  timezone,
  origin,
  canBook,
  canCharge,
  canDelete,
  onDeleted,
  onClose,
  onCreated,
  onUpdated,
}: Props) {
  const page = useRef<HTMLElement>(null),
    ref = useRef<HTMLDialogElement>(null),
    file = useRef<HTMLInputElement>(null),
    commentEditor = useRef<TaskEditorHandle>(null);
  const [version, setVersion] = useState(0),
    [editing, setEditing] = useState(false),
    [preview, setPreview] = useState<string | null>(null),
    [removedFiles, setRemovedFiles] = useState<Set<string>>(() => new Set()),
    [deleting, setDeleting] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [comment, setComment] = useState<TaskEditorValue>({ text: "", html: null });
  useMobileDialog(ref);
  const queue = useTaskFiles(busy);
  const [fragment, setFragment] = useState<string | null>(null);
  const commentTooLong = comment.text.trim().length > 8000 || (comment.html?.length ?? 0) > 120000;
  const [mentions, setMentions] = useState<string[]>([]);
  const [choosing, setChoosing] = useState(false);
  const [older, setOlder] = useState<TaskDetail["comments"]>([]);
  const [hasMore, setHasMore] = useState<boolean | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [pendingLinks, setPendingLinks] = useState<TaskLink[]>([]);
  const path = id ? "/api/tasks/" + encodeURIComponent(id) : null;
  const { data: detail, error: failure } = useData<TaskDetail>(path, version);
  const files = detail?.attachments.filter(file => !removedFiles.has(file.id)) ?? [];
  const commentFiles = new Map<string, TaskDetail["attachments"]>();
  for (const file of files) {
    if (!file.commentId) continue;
    const group = commentFiles.get(file.commentId) ?? [];
    group.push(file);
    commentFiles.set(file.commentId, group);
  }
  const task = detail?.task,
    canEdit =
      !!task &&
      (task.creatorId === team.current || taskAssignees(task).includes(team.current) || !!detail?.parent?.canManage);
  const dayFormat = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: timezone });
  const clockFormat = new Intl.DateTimeFormat("pt-BR", { timeStyle: "short", timeZone: timezone });
  const commentsByDay = new Map<string, TaskDetail["comments"]>();
  const history = [...new Map([...(detail?.comments ?? []),...older].map(row=>[row.id,row])).values()];
  const candidates = team.members.filter(m => task && m.id !== team.current &&
    [task.creatorId,...taskAssignees(task),...task.participantIds].includes(m.id));
  const choosePerson = (id: string, label: string) => {
    setMentions(old => old.includes(id) ? old : [...old,id]);
    commentEditor.current?.replaceMention(label);
    setFragment(null);
    setChoosing(false);
  };
  async function loadOlder() {
    if (!path || !history.length || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const data = await request<Pick<TaskDetail,"comments"|"hasOlderComments">>(path+"/comments?before="+history[history.length-1]!.id);
      setOlder(old=>[...old,...data.comments]);
      setHasMore(data.hasOlderComments);
    } catch (e) { setError((e as Error).message); }
    finally { setLoadingOlder(false); }
  }
  for (const entry of history) {
    const day = dayFormat.format(new Date(entry.createdAt));
    const group = commentsByDay.get(day);
    if (group) group.push(entry);
    else commentsByDay.set(day, [entry]);
  }
  const name = (id: string | null) =>
    team.members.find((m) => m.id === id)?.name || "Membro removido";
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  const refresh = () => {
    setVersion((v) => v + 1);
    onUpdated();
  };
  function fileRemoved(fileId: string) {
    setRemovedFiles(ids => new Set(ids).add(fileId));
    setNotice("Anexo removido.");
    refresh();
  }
  async function mutate(fn: () => Promise<unknown>, after?: () => void) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
      after?.();
      refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function uploadFiles(files: File[]) {
    if (!files.length || !path || busy) return;
    const issue = taskFileError(files);
    if (issue) {
      setNotice("");
      setError(issue);
      return;
    }
    void mutate(
      () => request(path + "/attachments", "POST", taskPayload(files)),
      () => setNotice(files.length === 1 ? "Arquivo anexado." : "Arquivos anexados."),
    );
  }
  useEffect(() => {
    if (!task || task.id !== id || editing || deleting || failure) return;
    function paste(e: ClipboardEvent) {
      // A click on the task background can leave document.body focused.
      // Editors own their clipboard and other dialogs must never upload here.
      const target = e.target;
      if (e.defaultPrevented || !e.clipboardData || document.querySelector('dialog[open], [aria-modal="true"]')) return;
      if (target !== document.body && (!(target instanceof Element) || !page.current?.contains(target)
        || target.closest('form, input, textarea, [contenteditable], [role="dialog"]'))) return;
      const files = clipboardFiles(e.clipboardData);
      if (!files.length) return;
      e.preventDefault();
      uploadFiles(files);
    }
    document.addEventListener("paste", paste);
    return () => document.removeEventListener("paste", paste);
  });
  async function attach(link: TaskLink) {
    if (!path) return;
    setPendingLinks((v) =>
      v.some((x) => sameLink(x, link)) ? v : [...v, link],
    );
    setError("");
    setBusy(true);
    try {
      const { task: fresh } = await request<TaskDetail>(path);
      if (!fresh.links.some((x) => sameLink(x, link)))
        await request(path, "PATCH", {
          revision: fresh.revision,
          links: [...fresh.links, link],
        });
      setPendingLinks((v) => v.filter((x) => !sameLink(x, link)));
      setNotice(
        link.kind === "booking"
          ? "Reunião vinculada à tarefa."
          : "Cobrança vinculada à tarefa.",
      );
      refresh();
    } catch (e) {
      setError(
        "O registro foi criado. Tente vincular o registro existente à tarefa. " +
          (e as Error).message,
      );
    } finally {
      setBusy(false);
    }
  }
  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setNotice("Link copiado.");
      setError("");
    } catch {
      setError(
        "O navegador não permitiu copiar. Use a opção de copiar o endereço do link.",
      );
    }
  }
  const close = () => {
    if (busy) return;
    if (!id) clearNewTask(newTaskKey(team.current, origin));
    onClose();
  };
  const panel = (
    <>
      <header className={`${s.dialogHead} ${id && !editing ? "crm-panel-heading" : "crm-brand-band crm-light-heading crm-band-actions"}`}>
        <div>
          <span className={`${s.dialogIcon} crm-band-icon`}>
            <ListTodo size={20} />
          </span>
          <div className={s.dialogTitle}>
            <h2 id="task-panel-title">
              {!id ? "Nova tarefa" : editing ? "Editar tarefa" : "Detalhes da tarefa"}
            </h2>
            {editing && task && <p className="crm-band-muted">{task.title}</p>}
          </div>
        </div>
        {id ? (
          <Button type="button" variant="outline" size="sm" onClick={close} disabled={busy}>
            <ArrowLeft size={16} aria-hidden /> Voltar às tarefas
          </Button>
        ) : (
          <button type="button" aria-label="Fechar tarefa" onClick={close}
            className="crm-band-button" disabled={busy}>
            <X size={19} />
          </button>
        )}
      </header>
      {failure && (
        <div className={s.panelBody}>
          <p className={s.alert} role="alert">
            {failure}
          </p>
          <Button variant="outline" onClick={() => setVersion((v) => v + 1)}>
            Tentar novamente
          </Button>
        </div>
      )}
      {!failure && id && !detail && (
        <p role="status" className={s.loading}>
          Carregando tarefa…
        </p>
      )}
      {(!id || (editing && detail)) && (
        <TaskForm
          detail={detail}
          initialListId={initialListId}
          origin={origin}
          timezone={timezone}
          team={team}
          setWorking={setBusy}
          onCancel={() => (id ? setEditing(false) : close())}
          onDelete={canDelete && task && (task.creatorId === team.current || task.assigneeId === team.current)
            ? () => setDeleting(true)
            : undefined}
          onReload={() => {
            setEditing(false);
            refresh();
          }}
          onSave={(t: Task) => {
            if (!id) onCreated(t.id, t.listId);
            else {
              setEditing(false);
              setNotice("Alterações salvas.");
              refresh();
            }
          }}
        />
      )}
      {!editing && detail && task && path && (
        <div className={s.panelBody}>
          <section className={`${s.taskTitle} crm-brand-band crm-light-heading`}>
            <div className={s.taskHeading}>
              <span className={s.state} data-done={task.status === "done"}>
                {task.status === "done" ? "Concluída" : "Em aberto"}
              </span>
              <h3>{task.title}</h3>
              {detail.parent && <Link className={`${s.parentTask} crm-band-muted`} href={"/tarefas/" + detail.parent.id}>Tarefa principal · {detail.parent.title}</Link>}
            </div>
            {canEdit && (
              <div className={`${s.actions} crm-band-actions`}>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    void mutate(() =>
                      request(path, "PATCH", {
                        revision: task.revision,
                        status: task.status === "done" ? "open" : "done",
                      }),
                    )
                  }
                >
                  {task.status === "done" ? (
                    <RotateCcw size={14} />
                  ) : (
                    <Check size={14} />
                  )}{" "}
                  {task.status === "done"
                    ? "Reabrir tarefa"
                    : "Concluir tarefa"}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setError("");
                    setNotice("");
                    setEditing(true);
                  }}
                >
                  <Pencil size={14} />
                  Editar tarefa
                </Button>
              </div>
            )}
          </section>
          <dl className={s.facts}>
            <div>
              <dt>
                <UserRound size={14} aria-hidden />
                {taskAssignees(task).length > 1 ? "Responsáveis" : "Responsável"}
              </dt>
              <dd>
                {taskAssignees(task).map(name).join(", ") || "Sem responsável"}
              </dd>
            </div>
            <div>
              <dt>
                <Calendar size={14} aria-hidden />
                Prazo
              </dt>
              <dd>
                {task.dueAt ? dateTime(task.dueAt, timezone) : "Sem prazo"}
              </dd>
            </div>
            <div>
              <dt>
                <Bell size={14} aria-hidden />
                Lembrete
              </dt>
              <dd>
                {task.reminderMinutes === null
                  ? "Sem lembrete"
                  : task.reminderMinutes === 0
                    ? "No horário"
                    : task.reminderMinutes % 1440 === 0
                      ? task.reminderMinutes / 1440 +
                        (task.reminderMinutes === 1440
                          ? " dia antes"
                          : " dias antes")
                      : task.reminderMinutes % 60 === 0
                        ? task.reminderMinutes / 60 + " h antes"
                        : task.reminderMinutes + " min antes"}
              </dd>
            </div>
            <div>
              <dt>
                <UsersRound size={14} aria-hidden />
                Criada por
              </dt>
              <dd>{name(task.creatorId)}</dd>
            </div>
            {task.participantIds.length > 0 && (
              <div className={s.wide}>
                <dt><UsersRound size={14} aria-hidden /> Compartilhada com</dt>
                <dd>{task.participantIds.map(name).join(", ")}</dd>
              </div>
            )}
          </dl>
          {task.description && (
            <section className={s.section}>
              <h3><FileText size={16} aria-hidden /> Descrição</h3>
              <TaskRichText text={task.description} html={task.descriptionHtml} />
            </section>
          )}
          {error && (
            <div role="alert" className={s.alert}>
              {error}{" "}
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setError("");
                  setVersion((v) => v + 1);
                }}
              >
                Atualizar tarefa
              </button>
            </div>
          )}
          {notice && (
            <p className={s.notice} role="status">
              {notice}
            </p>
          )}
          <div className={s.detailGrid}>
            <div className={s.work}>
              {!task.parentId && <Subtasks task={task} team={team} timezone={timezone} onUpdated={refresh} />}
              <section className={s.section} aria-label="Comentários da tarefa">
                <h3>
                  <MessageSquare size={16} aria-hidden />
                  Comentários
                </h3>
                {!detail.comments.length && <p className={s.sectionEmpty}>Nenhum comentário nesta tarefa.</p>}
                {detail.comments.length > 0 && (
                  <div className={s.commentHistory} aria-label="Histórico de comentários" role="region">
                    {Array.from(commentsByDay, ([day, entries]) => (
                      <div key={day}>
                        <h4 className={s.commentDay}>{day}</h4>
                        <ol className={s.comments}>
                          {entries.map((entry) => (
                            <li key={entry.id}>
                              <span className={s.avatar} aria-hidden>{initials(name(entry.authorId))}</span>
                              <div className={s.commentBubble}>
                                <header>
                                  <strong>{name(entry.authorId)}</strong>
                                  <time dateTime={entry.createdAt} title={dateTime(entry.createdAt, timezone)}>
                                    {clockFormat.format(new Date(entry.createdAt))}
                                  </time>
                                </header>
                                {entry.body && <TaskRichText text={entry.body} html={entry.bodyHtml} />}
                                {!entry.body && !commentFiles.has(entry.id) && (
                                  <small className={s.muted}>Anexo removido.</small>
                                )}
                                {commentFiles.get(entry.id)?.map(file => (
                                  <SavedTaskFile key={file.id} file={file} onPreview={setPreview} onRemoved={fileRemoved} />
                                ))}
                                {entry.mentionedIds?.length > 0 && <small>{entry.mentionedIds.map(id=>"@"+name(id)).join(" · ")}</small>}
                              </div>
                            </li>
                          ))}
                        </ol>
                      </div>
                    ))}
                  </div>
                )}
                {(hasMore ?? detail.hasOlderComments) && <Button size="sm" variant="ghost" disabled={loadingOlder} onClick={()=>void loadOlder()}>{loadingOlder ? "Carregando…" : "Ver comentários anteriores"}</Button>}
                <form
                  className={s.commentForm}
                  onPasteCapture={queue.onPasteCapture}
                  onSubmit={(e) => {
                    e.preventDefault();
                    if ((comment.text.trim() || queue.files.length) && !commentTooLong)
                      void mutate(
                        () =>
                          request(path + "/comments", "POST", taskPayload(queue.files, {
                            body: comment.text.trim(), bodyHtml: comment.html, mentions,
                          })),
                        () => {queue.clear();commentEditor.current?.clear();setMentions([]);setChoosing(false);setOlder([]);setHasMore(null);},
                      );
                  }}
                >
                  <TaskRichEditor
                    editorRef={commentEditor}
                    initialText={comment.text}
                    initialHtml={comment.html}
                    label="Comentário da tarefa"
                    placeholder="Registrar um comentário para a equipe…"
                    compact
                    onChange={setComment}
                    onMentionInput={(value) => { setFragment(value); setChoosing(value !== null); }}
                  />
                  {commentTooLong && <p role="status">Reduza o tamanho do comentário antes de adicionar.</p>}
                  {mentions.length > 0 && <div className="flex flex-wrap gap-2">{mentions.map(id=><button type="button" key={id} aria-label={"Remover menção a "+name(id)} className={s.mentionChip} onClick={()=>setMentions(ids=>ids.filter(x=>x!==id))}>@{name(id)} ×</button>)}</div>}
                  <PendingFiles queue={queue} comment>
                    <button type="button" className={s.mentionLink} aria-expanded={choosing} disabled={busy} onClick={()=>setChoosing(v=>!v)}>@ Mencionar pessoa</button>
                  </PendingFiles>
                  {choosing && <div className={s.peopleMenu} aria-label="Pessoas nesta tarefa">
                    {candidates.filter(m=>!mentions.includes(m.id) && (!fragment || m.name.toLocaleLowerCase().includes(fragment.trim().toLocaleLowerCase()))).map(m=><button key={m.id} type="button" onClick={()=>choosePerson(m.id,m.name)}>{m.name}</button>)}
                    <small>Para mencionar outra pessoa da equipe, inclua-a em Editar tarefa → Compartilhar.</small>
                  </div>}
                  <div className={s.commentFooter}>
                    <span><LockKeyhole size={13} aria-hidden /> Interno da tarefa</span>
                    <Button type="submit" size="sm" disabled={busy || (!comment.text.trim() && !queue.files.length) || commentTooLong}>
                      Adicionar comentário
                    </Button>
                  </div>
                </form>
              </section>
            </div>
            <aside className={s.resources}>
              <Productivity task={task} events={detail.events} timezone={timezone} name={name} busy={busy} run={canEdit?timer=>void mutate(()=>request(path,"PATCH",{revision:task.revision,timer})):undefined}/>
              <section className={s.section} aria-label="Organização da tarefa">
                <h3><Folder size={16} aria-hidden /> Organização</h3>
                <RecordLabels kind="task" key={"task-"+task.id} id={task.id} />
                <TaskListAssignment task={task} onUpdated={refresh} />
              </section>
              <section className={s.section}>
                <div className={s.subhead}>
                  <h3>
                    <Link2 size={16} />
                    Vínculos com o CRM
                  </h3>
                  {canEdit && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setEditing(true)}
                    >
                      Gerenciar vínculos
                    </button>
                  )}
                </div>
                {!task.links.length && (
                  <p className={s.muted}>
                    Vincule uma conversa, negociação ou outro registro à tarefa.
                  </p>
                )}
                <ul className={s.linkList}>
                  {task.links.map((link) => {
                    const l = detail.resolvedLinks.find((r) => sameLink(r, link));
                    return (
                      <li key={link.kind + link.id}>
                        <div className={s.linkInfo}>
                          <small>{linkKinds[link.kind]}</small>
                          {l?.href ? (
                            <Link href={l.href}>
                              {l.label}
                              <ArrowUpRight size={14} />
                            </Link>
                          ) : (
                            <span>Registro indisponível</span>
                          )}
                          {l?.externalUrl && (
                            <div className={s.linkActions}>
                              <a
                                href={l.externalUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                <ExternalLink size={13} />
                                {l.kind === "charge"
                                  ? "Abrir pagamento"
                                  : "Abrir reunião"}
                              </a>
                              <button
                                type="button"
                                onClick={() => void copy(l.externalUrl!)}
                              >
                                <Copy size={13} />
                                Copiar link
                              </button>
                            </div>
                          )}
                          {l &&
                            canEdit &&
                            task.status === "open" &&
                            link.kind === "conversation" &&
                            canBook && (
                              <ChatAgenda
                                meetingOnly
                                target={{ conversationId: link.id }}
                                name={l.label}
                                onSent={() => {}}
                                onBooked={(b) =>
                                  void attach({ kind: "booking", id: b.id })
                                }
                              />
                            )}
                          {l &&
                            canEdit &&
                            task.status === "open" &&
                            link.kind === "lead" &&
                            canCharge && (
                              <TaskCharge
                                leadId={link.id}
                                onCreated={(id) =>
                                  void attach({ kind: "charge", id })
                                }
                              />
                            )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
                {pendingLinks.map((l) => (
                  <Button
                    key={l.id}
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void attach(l)}
                  >
                    Vincular{" "}
                    {l.kind === "charge" ? "cobrança criada" : "reunião criada"}
                  </Button>
                ))}
              </section>
              <section className={s.section}>
                <div className={s.subhead}>
                  <h3>
                    <Paperclip size={16} />
                    Anexos
                    {files.length > 0 && (
                      <small>{files.length}</small>
                    )}
                  </h3>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => file.current?.click()}
                  >
                    Anexar arquivo
                  </button>
                  <input
                    type="file"
                    hidden
                    ref={file}
                    aria-label="Arquivo da tarefa"
                    accept={taskFileTypes}
                    multiple
                    onChange={e => {
                      uploadFiles(Array.from(e.target.files ?? []));
                      e.target.value = "";
                    }}
                  />
                </div>
                <p className={s.muted}>
                  Cole aqui com Ctrl+V ou ⌘V. Fora do comentário, o envio é imediato. Até 5 arquivos de 5 MB cada e 8 MB no total.
                </p>
                <ul className={s.attachments} aria-label="Anexos da tarefa">
                  {files.map((f) => (
                    <li key={f.id}><SavedTaskFile file={f} onPreview={setPreview} onRemoved={fileRemoved} /></li>
                  ))}
                </ul>
              </section>
            </aside>
          </div>
        </div>
      )}
    </>
  );
  if (id) return (
    <main ref={page} className={s.page}>
      <div className={editing ? s.editorPage : s.detailContent}>{panel}</div>
      {preview && detail && detail.task.id === id && (
        <TaskAttachmentDialog task={detail.task} files={files} onRemoved={fileRemoved} selectedId={preview} onClose={() => setPreview(null)} />
      )}
      {deleting && task && (
        <DeleteTaskDialog
          task={task}
          onCancel={() => setDeleting(false)}
          onDeleted={() => {
            setDeleting(false);
            setEditing(false);
            onUpdated();
            (onDeleted ?? onClose)();
          }}
        />
      )}
    </main>
  );
  return (
    <dialog
      ref={ref}
      className={s.dialog}
      aria-labelledby="task-panel-title"
      onCancel={(event) => {
        // A file picker also dispatches cancel when closed without a selection.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
    >
      {panel}
    </dialog>
  );
}

export function TaskPage(props: Pick<Props,"id"|"team"|"timezone"|"canBook"|"canCharge"|"canDelete">) {
  const router = useRouter();
  return <TaskDialog {...props} origin={null} onClose={()=>router.push("/tarefas")} onDeleted={()=>router.replace("/tarefas")} onCreated={id=>router.push("/tarefas/"+id)} onUpdated={()=>window.dispatchEvent(new Event("action-reminders-changed"))}/>;
}
