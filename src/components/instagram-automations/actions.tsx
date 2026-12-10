"use client";

import { MessageCircle, MoreHorizontal, Pause, Play, RotateCcw, Send, Sparkles, Trash2, X } from "lucide-react";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export const instagramAutomationEndpoint = "/api/settings/instagram-automations";
export async function instagramAction(body: object) {
  const response = await fetch(instagramAutomationEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error?.message ?? "Não foi possível concluir a ação.");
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
  if (!expanded) return <Button variant="outline" size="sm" className="self-start" type="button" onClick={() => setExpanded(true)}>
    <MessageCircle size={15} aria-hidden /> Responder
  </Button>;
  return <form className="grid w-full min-w-0 gap-3 rounded-xl border border-brand-soft bg-brand-tint/40 p-3 sm:p-4" onSubmit={async event => {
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
  const menu = useRef<HTMLDetailsElement>(null);
  async function run(action: "delete" | "reset") {
    setBusy(true);
    setNotice("");
    try {
      await instagramAction({ action, id, ...(action === "delete" ? { releaseNext } : {}) });
      if (menu.current) menu.current.open = false;
      if (action === "delete") router.refresh();
      else setNotice("O próximo comentário poderá disparar esta automação.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Não foi possível concluir a ação."); }
    finally { setBusy(false); setConfirmDelete(false); }
  }
  if (!canDelete && !canReset) return null;
  return <div className="relative shrink-0">
    <details ref={menu} onToggle={event => { if (!event.currentTarget.open) setConfirmDelete(false); }}
      onKeyDown={event => {
        if (event.key === "Escape" && event.currentTarget.open) {
          event.currentTarget.open = false;
          event.currentTarget.querySelector("summary")?.focus();
        }
      }}>
      <summary aria-label="Ações do comentário" title="Ações do comentário"
        className="grid size-9 cursor-pointer list-none place-items-center rounded-lg border bg-card text-muted-foreground hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <MoreHorizontal size={18} aria-hidden />
      </summary>
      <div className="absolute right-0 top-full z-20 mt-1.5 w-56 rounded-xl border bg-popover p-1.5 shadow-lg">
        {!confirmDelete ? <>
          {canReset && <Button size="sm" type="button" variant="ghost" className="w-full justify-start" disabled={busy}
            onClick={() => void run("reset")}><RotateCcw size={14} aria-hidden /> Liberar novo disparo</Button>}
          {canDelete && <Button size="sm" type="button" variant="ghost" className="w-full justify-start text-destructive" disabled={busy}
            onClick={() => setConfirmDelete(true)}><Trash2 size={14} aria-hidden /> Excluir do Instagram</Button>}
        </> : <div className="space-y-2 p-2 text-sm">
          <p className="font-medium">Excluir este comentário?</p>
          {canReset && <label className="flex items-start gap-2 text-xs">
            <input type="checkbox" checked={releaseNext} className="mt-0.5" onChange={event => setReleaseNext(event.target.checked)} />
            Liberar o próximo disparo
          </label>}
          <div className="flex justify-end gap-1">
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setConfirmDelete(false)}>Cancelar</Button>
            <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={() => void run("delete")}>Excluir</Button>
          </div>
        </div>}
      </div>
    </details>
    {notice && <p role="status" className="absolute right-0 top-full z-10 mt-1.5 w-56 rounded-xl border bg-popover p-2 text-xs text-muted-foreground shadow-sm">{notice}</p>}
  </div>;
}
