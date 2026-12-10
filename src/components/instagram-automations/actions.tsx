"use client";

import { MessageCircle, Send, Sparkles, X } from "lucide-react";
import { useState } from "react";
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

export function InstagramActionButton({ action, label, success }: { action: object; label: string; success: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="sm" type="button" disabled={busy} onClick={async () => {
        setBusy(true);
        setNotice("");
        try {
          await instagramAction(action);
          setNotice(success);
          router.refresh();
        } catch (error) {
          setNotice(error instanceof Error ? error.message : "Não foi possível concluir a ação.");
        } finally { setBusy(false); }
      }}>{busy ? "Aguarde…" : label}</Button>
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
  return <form className="grid gap-2 rounded-xl border bg-muted/40 p-3 sm:p-4" onSubmit={async event => {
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
    <Textarea id={"resposta-" + id} className="min-h-20 bg-background" value={reply} onChange={event => setReply(event.target.value)}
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
  async function run(action: "delete" | "reset") {
    setBusy(true);
    try {
      await instagramAction({ action, id, ...(action === "delete" ? { releaseNext } : {}) });
      if (action === "delete") router.refresh();
      else setNotice("O próximo comentário poderá disparar esta automação.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Não foi possível concluir a ação."); }
    finally { setBusy(false); setConfirmDelete(false); }
  }
  if (!canDelete && !canReset) return null;
  return <details className="text-sm">
    <summary className="w-fit cursor-pointer text-muted-foreground hover:text-foreground">Mais ações</summary>
    <div className="mt-2 flex flex-wrap gap-2">
      {canReset && <Button size="sm" type="button" variant="outline" disabled={busy} onClick={() => void run("reset")}>Liberar novo disparo</Button>}
      {canDelete && !confirmDelete && <Button size="sm" type="button" variant="outline" disabled={busy} onClick={() => setConfirmDelete(true)}>Excluir do Instagram</Button>}
    </div>
    {confirmDelete && <div className="mt-2 flex flex-wrap items-center gap-2">
      <p className="basis-full">Excluir este comentário da publicação?</p>
      {canReset && <label className="flex basis-full items-center gap-2 text-xs">
        <input type="checkbox" checked={releaseNext} onChange={event => setReleaseNext(event.target.checked)} />
        Liberar o próximo disparo desta pessoa
      </label>}
      <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={() => void run("delete")}>Confirmar exclusão</Button>
      <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>Cancelar</Button>
    </div>}
    {notice && <p role="status" className="mt-2 text-xs text-muted-foreground">{notice}</p>}
  </details>;
}
