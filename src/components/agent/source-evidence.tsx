"use client";
import { useState } from "react";
import { cited } from "@/lib/agent-evidence";
import type { SourceHit } from "@/lib/agent-retrieval";
import { BookOpen } from "lucide-react";
type Data = { hits: SourceHit[]; reply: string };
export function SourceEvidence({
  turn,
  hits,
  reply = "",
}: {
  turn?: string;
  hits?: SourceHit[];
  reply?: string;
}) {
  const [data, set] = useState<Data>();
  const [busy, wait] = useState(false);
  const [failed, fail] = useState(false);
  async function read() {
    wait(true);
    fail(false);
    try {
      const response = await fetch(
        "/api/agent/evidence?turn=" + encodeURIComponent(turn!),
        { cache: "no-store" },
      );
      if (!response.ok) throw Error();
      set(await response.json());
    } catch {
      fail(true);
    } finally {
      wait(false);
    }
  }
  const result = hits ? { hits, reply } : data;
  if (!result)
    return turn ? (
      <button
        type="button"
        className="inline-flex items-center gap-1 text-xs font-semibold text-brand-text"
        disabled={busy}
        onClick={read}
      >
        <BookOpen size={14} />
        {busy
          ? "Consultando…"
          : failed
            ? "Fontes indisponíveis · Tentar novamente"
            : "Ver fontes da IA"}
      </button>
    ) : null;
  if (!result.hits.length)
    return turn ? <span>Nenhuma fonte disponível.</span> : null;
  return (
    <div className="my-2 space-y-1 text-xs text-text-2">
      <strong>{turn ? "Fontes consultadas" : "Trechos de documentos consultados"} ({result.hits.length})</strong>
      {result.hits.map((h) => (
        <details
          key={h.id + ":" + h.chunk}
          className="rounded-xl border border-border bg-card p-2 [overflow-wrap:anywhere]"
        >
          <summary className="cursor-pointer font-medium">
            {h.source} · v{h.version} · trecho {h.chunk}{" "}
            <span className="text-brand-text">
              {cited(h.part, result.reply) ? "Citado" : "Consultado"}
            </span>
          </summary>
          <blockquote className="mt-2 whitespace-pre-wrap">{h.part}</blockquote>
        </details>
      ))}
    </div>
  );
}
