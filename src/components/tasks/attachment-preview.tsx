"use client";

import { ChevronLeft, ChevronRight, Download, FileImage, FileText, Paperclip, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button, buttonVariants } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { cn } from "@/lib/utils";
import { RemoveTaskFile } from "./remove-task-file";
import { request, type Task, type TaskDetail } from "./model";
import s from "./attachment-preview.module.css";

type Attachment = TaskDetail["attachments"][number];
type Preview =
  | { kind: "image" | "pdf"; url: string }
  | { kind: "text"; text: string; limited: boolean }
  | { kind: "unsupported" | "error" };
const textLimit = 100_000;

export function TaskAttachmentButton({ task, className, onRemoved }: {
  task: Task;
  className?: string;
  onRemoved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const countId = useId();
  const count = task.attachmentCount;
  if (!count) return null;
  const hint = count === 1 ? "1 anexo" : count + " anexos";
  return (
    <>
      <button type="button" className={cn(s.clip, className)} aria-label={"Ver anexos de " + task.title}
        title={hint + " · Visualizar"} aria-describedby={countId} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Paperclip size={14} aria-hidden />{count}
        <small id={countId} hidden>{hint}</small>
      </button>
      {open && <TaskAttachmentDialog task={task} onRemoved={onRemoved} onClose={() => setOpen(false)} />}
    </>
  );
}

function FilePreview({ file }: { file: Attachment }) {
  const [preview, setPreview] = useState<Preview>();
  const [zoom, setZoom] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let url: string | undefined;
    async function load() {
      const response = await fetch(file.url, { cache: "no-store", signal });
      if (!response.ok) throw new Error();
      const type = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
      if (!type || type !== file.mime) throw new Error();
      if (type === "text/plain") {
        const text = await response.text();
        if (!signal.aborted) setPreview({ kind: "text", text: text.slice(0, textLimit), limited: text.length > textLimit });
        return;
      }
      const pdf = type === "application/pdf";
      if (pdf ? navigator.pdfViewerEnabled === false : !["image/png", "image/jpeg", "image/webp"].includes(type)) {
        if (!signal.aborted) setPreview({ kind: "unsupported" });
        return;
      }
      const bytes = await response.arrayBuffer();
      if (signal.aborted) return;
      url = URL.createObjectURL(new Blob([bytes], { type }));
      setPreview({ kind: pdf ? "pdf" : "image", url });
    }
    load().catch(() => {
      if (!signal.aborted) setPreview({ kind: "error" });
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [file.url, file.mime, attempt]);

  if (!preview) return <p role="status">Carregando prévia…</p>;
  if (preview.kind === "text") return (
    <div className={s.text}>
      {preview.limited && <p>Prévia parcial. Baixe o arquivo para ler o texto completo.</p>}
      <pre>{preview.text}</pre>
    </div>
  );
  if (preview.kind === "pdf") return <iframe title={file.name} src={preview.url + "#navpanes=0&view=FitH"} className={s.pdf} />;
  if (preview.kind === "image") {
    const Zoom = zoom ? ZoomOut : ZoomIn;
    return (
      <button type="button" className={s.image} data-zoom={zoom}
        aria-label={zoom ? "Ajustar à janela" : "Ampliar imagem"} onClick={() => setZoom(!zoom)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img alt={file.name} src={preview.url} onError={() => setPreview({ kind: "error" })} />
        <span><Zoom size={18} aria-hidden /></span>
      </button>
    );
  }
  if (preview.kind === "unsupported") return <p>Prévia indisponível neste navegador. Baixe o arquivo para abrir.</p>;
  return <Failure onRetry={() => { setPreview(undefined); setAttempt(n => n + 1); }} />;
}

function Failure({ onRetry }: { onRetry: () => void }) {
  return (
    <div className={s.failure} role="alert">
      Não foi possível carregar a prévia.
      <Button type="button" variant="outline" onClick={onRetry}>Tentar novamente</Button>
    </div>
  );
}

export function TaskAttachmentDialog({ task, files, selectedId, onClose, onRemoved }: {
  task: Task;
  files?: Attachment[];
  selectedId?: string;
  onRemoved: (id: string) => void;
  onClose: () => void;
}) {
  const [loaded, setLoaded] = useState<Attachment[]>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState(selectedId);
  const items = files ?? loaded;
  const index = Math.max(0, items?.findIndex(f => f.id === selected) ?? 0);
  const current = items?.[index];
  const activeFile = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    activeFile.current?.scrollIntoView({ block: "nearest" });
  }, [current?.id]);
  useEffect(() => {
    if (files) return;
    const controller = new AbortController();
    const { signal } = controller;
    request<Pick<TaskDetail, "attachments">>(`/api/tasks/${task.id}/attachments`, "GET", undefined, signal)
      .then(data => {
        if (!signal.aborted) setLoaded(data.attachments);
      })
      .catch(() => {
        if (!signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [files, task.id, attempt]);

  function removed(id: string) {
    const remaining = items?.filter(file => file.id !== id) ?? [];
    if (!remaining.length) onClose();
    else {
      if (!files) setLoaded(remaining);
      setSelected(remaining[Math.min(index, remaining.length - 1)]!.id);
    }
    onRemoved(id);
  }

  return createPortal(
    <CrmDialog title="Anexos da tarefa" icon={Paperclip} wide onClose={onClose}
      description={task.title.length > 100 ? task.title.slice(0, 99) + "…" : task.title}
      footer={current && items && (
        <div className={s.actions}>
          {items.length > 1 && <div className={s.pager}>
            <Button type="button" variant="outline" size="icon" aria-label="Anexo anterior"
              disabled={!index} onClick={() => setSelected(items[index - 1]!.id)}>
              <ChevronLeft size={16} aria-hidden />
            </Button>
            <span aria-live="polite">{index + 1} de {items.length}</span>
            <Button type="button" variant="outline" size="icon" aria-label="Próximo anexo"
              disabled={index === items.length - 1} onClick={() => setSelected(items[index + 1]!.id)}>
              <ChevronRight size={16} aria-hidden />
            </Button>
          </div>}
          <div className={s.fileActions}>
            <RemoveTaskFile key={current.id} file={current} inPreview onRemoved={removed} />
            <a className={buttonVariants()} href={current.url} download={current.name}>
              <Download size={16} aria-hidden /> Baixar arquivo
            </a>
          </div>
        </div>
      )}>
      {error ? <Failure onRetry={() => { setError(false); setAttempt(n => n + 1); }} />
        : !items ? <p role="status">Buscando anexos…</p>
        : !current ? <p role="status">Esta tarefa não tem mais anexos.</p>
        : (
          <div className={s.layout}>
            <div className={s.list} role="group" aria-label="Arquivos">
              {items.map(file => {
                const Icon = file.mime.startsWith("image/") ? FileImage : FileText;
                return (
                  <button type="button" key={file.id} aria-label={"Visualizar " + file.name}
                    aria-pressed={file.id === current.id} onClick={() => setSelected(file.id)}
                    ref={file.id === current.id ? activeFile : undefined}>
                    <Icon size={18} aria-hidden />
                    <span>{file.name}
                      <small>{file.commentId ? "Comentário" : "Tarefa"} · {Math.ceil(file.size / 1024)} KB</small>
                    </span>
                  </button>
                );
              })}
            </div>
            <div className={s.stage}>
              <FilePreview key={current.id} file={current} />
            </div>
          </div>
        )}
    </CrmDialog>, document.body,
  );
}
