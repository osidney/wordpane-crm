"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const instagramAutomationEndpoint = "/api/settings/instagram-automations";
export async function instagramAction(body: object) {
  const response = await fetch(instagramAutomationEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error?.message ?? "Não foi possível concluir a ação.");
  return result as { id?: string };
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
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  return (
    <form className="mt-3 flex flex-wrap gap-2" onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      setBusy(true);
      setNotice("");
      try {
        await instagramAction({ action: "reply", id, text: reply });
        setReply("");
        router.refresh();
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "Não foi possível responder.");
        router.refresh();
      } finally { setBusy(false); }
    }}>
      <Input className="min-w-48 flex-1" value={reply} onChange={event => setReply(event.target.value)} placeholder="Escreva uma resposta pública" aria-label="Resposta pública" maxLength={1000} required />
      <Button type="submit" size="sm" variant="outline" disabled={busy || !reply.trim()}>{busy ? "Enviando…" : "Responder"}</Button>
      {notice && <p role="status" className="w-full text-sm text-muted-foreground">{notice}</p>}
    </form>
  );
}
