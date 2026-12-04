"use client";
import { useEffect, useState } from "react";
import { LockKeyhole } from "lucide-react";
import type { AudioNote } from "@/lib/audio/notes";
import type { MessageDto } from "@/lib/types";
export function useAudioNotes(messages: MessageDto[]) {
  const audio = messages.filter(
    (m) =>
      m.direction === "in" && m.media?.kind === "audio" && m.type !== "revoked",
  );
  const conversation = audio[0]?.conversationId;
  const key = audio.map((m) => m.id).join(",");
  const [result, setResult] = useState<{
    conversation: string;
    notes: Record<string, AudioNote>;
  } | null>(null);
  useEffect(() => {
    if (!conversation) return;
    const c = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const r = await fetch(
          "/api/conversations/" +
            encodeURIComponent(conversation!) +
            "/audio-notes",
          { signal: c.signal, cache: "no-store" },
        );
        if (!r.ok) throw Error();
        const { notes }: { notes: AudioNote[] } = await r.json();
        if (c.signal.aborted) return;
        setResult({
          conversation: conversation!,
          notes: Object.fromEntries(notes.map((n) => [n.id, n])),
        });
        if (notes.some((n) => n.state === "pending"))
          timer = setTimeout(refresh, 4000);
      } catch {
        if (!c.signal.aborted) timer = setTimeout(refresh, 15000);
      }
    }
    void refresh();
    return () => {
      c.abort();
      clearTimeout(timer);
    };
  }, [conversation, key]);
  return result?.conversation === conversation ? result?.notes : undefined;
}
export function AudioNoteCard({ note }: { note: AudioNote }) {
  return (
    <aside
      aria-label="Nota interna do áudio"
      className="mt-1 mb-2 w-fit max-w-[min(92%,36rem)] space-y-1.5 rounded-xl border border-border bg-background px-3 py-2 text-sm"
    >
      <div className="flex items-center gap-1.5 text-xs font-semibold text-text-2">
        <LockKeyhole size={13} /> Nota interna do áudio
      </div>
      {note.summary && (
        <div>
          <strong className="text-xs">Resumo</strong>
          <p className="whitespace-pre-wrap break-words">{note.summary}</p>
        </div>
      )}
      {note.transcript &&
        (note.summary ? (
          <details>
            <summary className="cursor-pointer text-xs">
              Ler transcrição
            </summary>
            <p className="mt-1 whitespace-pre-wrap break-words">
              {note.transcript}
            </p>
          </details>
        ) : (
          <div>
            <strong className="text-xs">Transcrição</strong>
            <p className="whitespace-pre-wrap break-words">{note.transcript}</p>
          </div>
        ))}
      {note.state === "pending" && <small>Processando áudio…</small>}
      {note.state === "failed" && (
        <p className="text-xs">
          {note.error || "Não foi possível processar o áudio."}
        </p>
      )}
    </aside>
  );
}
