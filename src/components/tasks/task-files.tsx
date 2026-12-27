"use client";

import { Download, Eye, FileImage, FileText, MessageSquare, Paperclip, X } from "lucide-react";
import { useRef, useState, type ClipboardEvent, type ReactNode } from "react";
import { taskFileError, taskFileTypes } from "@/lib/task-files";
import { RemoveTaskFile } from "./remove-task-file";
import type { TaskDetail } from "./model";
import s from "./task-files.module.css";

export function taskPayload(files: File[], payload?: unknown) {
  if (!files.length) return payload;
  const data = new FormData();
  if (payload !== undefined) data.append("payload", JSON.stringify(payload));
  for (const file of files) data.append("file", file);
  return data;
}

export function clipboardFiles(data: DataTransfer) {
  const files = Array.from(data.files);
  if (!files.length) {
    for (const item of Array.from(data.items ?? [])) {
      const file = item.kind === "file" && item.getAsFile();
      if (file) files.push(file);
    }
  }
  return files.map((file, i) => {
    // Some browsers omit the extension on a pasted screenshot.
    const ext = /^image\/(png|jpeg|webp)$/.exec(file.type)?.[1];
    return ext && !file.name.includes(".")
      ? new File([file], "captura-" + (i + 1) + "." + ext, { type: file.type })
      : file;
  });
}

export function useTaskFiles(busy: boolean) {
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState("");
  function update(next: File[]) {
    if (busy) return;
    const issue = taskFileError(next);
    setError(issue ?? "");
    if (!issue) setFiles(next);
  }
  function onPasteCapture(e: ClipboardEvent<HTMLFormElement>) {
    const pasted = clipboardFiles(e.clipboardData);
    if (!pasted.length) return;
    e.preventDefault();
    e.stopPropagation();
    update([...files, ...pasted]);
  }
  function clear() {
    setFiles([]);
    setError("");
  }
  return { files, busy, error, update, clear, onPasteCapture };
}

function FileInfo({ file }: { file: { name: string; size: number } }) {
  const Icon = /\.(png|jpe?g|webp)$/i.test(file.name) ? FileImage : FileText;
  return (
    <>
      <Icon size={16} aria-hidden />
      <span>{file.name}</span>
      <small>{Math.max(1, Math.ceil(file.size / 1024))} KB</small>
    </>
  );
}

export function PendingFiles({ queue, comment, children }: {
  queue: ReturnType<typeof useTaskFiles>;
  comment?: boolean;
  children?: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const { files, busy, update, error } = queue;
  return (
    <div className={s.group}>
      <div className={s.controls}>
        {children}
        <button type="button" disabled={busy} className={s.attach} onClick={() => input.current?.click()}>
          <Paperclip size={14} aria-hidden />
          {comment ? "Anexar ao comentário" : "Anexar à tarefa"}
        </button>
        <input
          ref={input}
          aria-label={comment ? "Arquivos do comentário" : "Arquivos da tarefa"}
          type="file" hidden multiple disabled={busy} accept={taskFileTypes}
          onChange={e => {
            update([...files, ...Array.from(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
      </div>
      <small>Cole com Ctrl+V ou ⌘V · PDF, JPG, PNG, WebP ou TXT · até 5 MB por arquivo e 8 MB por envio (5 arquivos).</small>
      {error && <span className={s.error} role="alert">{error}</span>}
      {files.length > 0 && (
        <div className={s.group} aria-live="polite">
          {files.map((file, index) => (
            <div className={s.item} key={file.name + index}>
              <FileInfo file={file} />
              <button type="button" aria-label={"Remover " + file.name} disabled={busy}
                onClick={() => update(files.filter((_, i) => i !== index))}>
                <X size={15} aria-hidden />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function SavedTaskFile({ file, onPreview, onRemoved }: {
  file: TaskDetail["attachments"][number];
  onPreview: (id: string) => void;
  onRemoved: (id: string) => void;
}) {
  const Icon = file.mime.startsWith("image/") ? FileImage : FileText;
  return (
    <div className={s.saved}>
      <button type="button" className={s.preview} aria-label={"Visualizar " + file.name} aria-haspopup="dialog"
        title="Visualizar anexo" onClick={() => onPreview(file.id)}>
        <Icon size={17} aria-hidden />
        <span>
          <span>{file.name}</span>
          <small>
            {file.commentId && <><MessageSquare size={12} aria-hidden /> Comentário · </>}
            {Math.max(1, Math.ceil(file.size / 1024))} KB
          </small>
        </span>
        <Eye size={16} aria-hidden />
      </button>
      <a href={file.url} download={file.name} aria-label={"Baixar " + file.name} title="Baixar arquivo">
        <Download size={16} aria-hidden />
      </a>
      <RemoveTaskFile file={file} onRemoved={onRemoved} />
    </div>
  );
}
