"use client";

import { MessageCircle, MoreHorizontal, Pause, Play, RotateCcw, Send, Sparkles, Trash2, X } from "lucide-react";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Textarea } from "@/components/ui/textarea";

export const instagramAutomationEndpoint = "/api/settings/instagram-automations";
export async function instagramAction(body: object) {
  const response = await fetch(instagramAutomationEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(
    new Error(result.error?.message ?? "Não foi possível concluir a ação."), { code: result.error?.code },
  );
  return result as { id?: string; draft?: string; next?: string | null };
}

export function InstagramActionButton({ action, label, success, intent }: { action: object; label: string; success: string; intent?: "pause" | "activate" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant={intent === "activate" ? "default" : "outline"} size="sm" type="button" disabled={busy} onClick={async () => {
        setBusy(true);
        setNotice("");
        try {
          await instagramAction(action);
          setNotice(success);
          router.refresh();
        } catch (error) {
          setNotice(error instanceof Error ? error.message : "Não foi possível concluir a ação.");
        } finally { setBusy(false); }
      }}>{intent === "activate" ? <Play size={14} aria-hidden /> : intent === "pause" ? <Pause size={14} aria-hidden /> : null}{busy ? "Aguarde…" : label}</Button>
      {notice && <p role="status" className="max-w-md text-sm text-muted-foreground">{notice}</p>}
    </div>
  );
}

export function InstagramPublicReply({ id }: { id: string }) {
  const router = useRouter();
  const [expanded, setExpanded] = useState(false);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [sent, setSent] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const tooLong = new TextEncoder().encode(reply.trim()).length > 1000;
  if (sent) return <p role="status" className="text-sm font-medium text-primary">Resposta publicada.</p>;
  if (!expanded) return <Button variant="default" size="sm" className="self-start" type="button" onClick={() => setExpanded(true)}>
    <MessageCircle size={15} aria-hidden /> Responder
  </Button>;
  return <form className="grid w-full min-w-0 gap-3 rounded-xl border border-brand-soft bg-brand-tint p-3 sm:p-4" onSubmit={async event => {
    event.preventDefault();
    if (busy || tooLong || !reply.trim()) return;
    setBusy(true);
    setNotice("");
    try {
      await instagramAction({ action: "reply", id, text: reply });
      setSent(true);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Não foi possível responder.");
    } finally {
      setBusy(false);
      router.refresh();
    }
  }}>
    <div className="flex items-center justify-between gap-2">
      <label htmlFor={"resposta-" + id} className="text-sm font-semibold">Resposta pública</label>
      <Button type="button" size="icon" variant="ghost" className="size-8" aria-label="Fechar resposta"
        disabled={busy} onClick={() => setExpanded(false)}><X size={16} aria-hidden /></Button>
    </div>
    <Textarea id={"resposta-" + id} className="min-h-20 bg-card" autoFocus value={reply} onChange={event => setReply(event.target.value)}
      placeholder="Escreva um comentário em resposta…" maxLength={1000} disabled={busy} required />
    <div className="flex flex-wrap items-center justify-end gap-2">
      {tooLong && <p className="mr-auto text-xs text-destructive">Use até 1.000 bytes na resposta.</p>}
      <Button type="button" variant="outline" size="sm" disabled={busy || suggesting} onClick={async () => {
        setSuggesting(true);
        setNotice("");
        try {
          const result = await instagramAction({ action: "draft", id });
          if (result.draft) setReply(result.draft);
        } catch (error) { setNotice(error instanceof Error ? error.message : "Sugestão indisponível."); }
        finally { setSuggesting(false); }
      }}><Sparkles size={15} aria-hidden /> {suggesting ? "Preparando…" : "Sugerir com IA"}</Button>
      <Button type="submit" size="sm" disabled={busy || suggesting || tooLong || !reply.trim()}><Send size={15} aria-hidden />
        {busy ? "Publicando…" : "Publicar resposta"}
      </Button>
    </div>
    {notice && <p role="alert" className="text-sm text-destructive">{notice}</p>}
  </form>;
}

export function InstagramCommentActions({ id, canDelete, canReset }: { id: string; canDelete: boolean; canReset: boolean }) {
  const router = useRouter();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [releaseNext, setReleaseNext] = useState(false);
  const [canArchive, setCanArchive] = useState(false);
  const menu = useRef<HTMLDetailsElement>(null);

  function closeMenu() {
    if (!menu.current) return;
    menu.current.open = false;
    menu.current.querySelector("summary")?.focus();
  }

  async function run(action: "delete" | "reset" | "archive_comment") {
    setBusy(true);
    setNotice("");
    try {
      await instagramAction({ action, id, ...(action === "delete" ? { releaseNext } : {}) });
      closeMenu();
      if (action !== "reset") {
        setConfirmDelete(false);
        router.refresh();
      } else {
        setNotice("O próximo comentário poderá disparar esta automação.");
      }
    } catch (error) {
      if (action === "delete") setCanArchive(error instanceof Error && "code" in error && error.code === "delete_unconfirmed");
      setNotice(error instanceof Error ? error.message : "Não foi possível concluir a ação.");
    } finally {
      setBusy(false);
    }
  }

  if (!canDelete && !canReset) return null;
  return <div className="relative shrink-0">
    <details ref={menu} onKeyDown={event => {
      if (event.key === "Escape" && event.currentTarget.open) closeMenu();
    }}>
      <summary aria-label="Ações do comentário" title="Ações do comentário"
        className="grid size-9 cursor-pointer list-none place-items-center rounded-lg border bg-card text-muted-foreground hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <MoreHorizontal size={18} aria-hidden />
      </summary>
      <div className="absolute right-0 top-full z-20 mt-1.5 w-56 rounded-xl border bg-popover p-1.5 shadow-lg">
        {canReset && <Button size="sm" type="button" variant="ghost" className="w-full justify-start" disabled={busy}
          onClick={() => { closeMenu(); void run("reset"); }}><RotateCcw size={14} aria-hidden /> Liberar novo disparo</Button>}
        {canDelete && <Button size="sm" type="button" variant="ghost" className="w-full justify-start text-destructive" disabled={busy}
          onClick={() => {
            closeMenu();
            setNotice("");
            setReleaseNext(false);
            setCanArchive(false);
            setConfirmDelete(true);
          }}><Trash2 size={14} aria-hidden /> Excluir do Instagram</Button>}
      </div>
    </details>
    {confirmDelete && <CrmDialog confirmation="danger" compact title="Excluir comentário do Instagram"
      description="O comentário será removido da publicação." icon={Trash2} busy={busy}
      onClose={() => { setConfirmDelete(false); setNotice(""); }}
      footer={<>
        <Button type="button" variant="outline" data-dialog-autofocus disabled={busy}
          onClick={() => { setConfirmDelete(false); setNotice(""); }}>Cancelar</Button>
        <Button type="button" variant="destructive" disabled={busy} onClick={() => void run("delete")}>
          {busy ? "Excluindo…" : "Confirmar exclusão"}
        </Button>
      </>}>
      {canReset && <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={releaseNext} disabled={busy} className="mt-0.5"
          onChange={event => setReleaseNext(event.target.checked)} />
        Liberar o próximo disparo
      </label>}
      {notice && <p role="alert" className="mt-2 text-sm text-destructive">{notice}</p>}
      {canArchive && <Button type="button" size="sm" variant="outline" className="mt-3" disabled={busy}
        onClick={() => void run("archive_comment")}>Remover apenas do CRM</Button>}
    </CrmDialog>}
    {!confirmDelete && notice && <p role="status" className="absolute right-0 top-full z-10 mt-1.5 w-56 rounded-xl border bg-popover p-2 text-xs text-muted-foreground shadow-sm">{notice}</p>}
  </div>;
}
