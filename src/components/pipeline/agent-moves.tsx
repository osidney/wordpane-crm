"use client";
import { createContext, useContext, useState } from "react";
import { History, Sparkles, ArrowUpRight } from "lucide-react";
import { Portrait } from "@/components/agent/portrait";
import { PhotoOverlay } from "@/components/avatar";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { initials } from "@/lib/utils";
import {
  agentTimeline,
  type MovingLead,
  type StageMove,
} from "@/lib/stage-agent";

export const MovePhotos = createContext<Record<string, string>>({});
export const LiveMoves = createContext<string[]>([]);

function MoveLine({ move, full = false }: { move: StageMove; full?: boolean }) {
  const photos = useContext(MovePhotos);
  const a = move.agent;
  const name = a?.name || "Automação";
  const photo = a && Object.hasOwn(photos, a.id) ? photos[a.id] : null;
  const time = new Date(move.at).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  return (
    <span className="flex min-w-0 items-center gap-2 text-left">
      <span
        className="relative grid size-7 shrink-0 place-items-center overflow-hidden rounded-full bg-brand-tint text-xs font-semibold text-brand-text"
        aria-hidden
      >
        {a ? initials(name) : <Sparkles size={14} />}
        {photo ? (
          <PhotoOverlay src={photo} />
        ) : a?.template ? (
          <Portrait
            policy={{ template: a.template }}
            className="absolute inset-0 rounded-full"
          />
        ) : null}
      </span>
      <span
        className={
          "min-w-0 text-xs " + (full ? "break-words" : "[&>span]:truncate")
        }
      >
        <span className="block font-semibold text-brand-text">
          {name}
          {a && " · IA"} · <time dateTime={move.at}>{time}</time>
        </span>
        <span className="block text-text-2">
          {move.from} → {move.to}
        </span>
      </span>
    </span>
  );
}

export function MoveBadge({ move }: { move: StageMove }) {
  const live = useContext(LiveMoves).includes(move.id);
  return (
    <div
      className={
        "rounded-xl bg-brand-tint px-2 py-1.5 " +
        (live ? "ring-1 ring-brand motion-safe:animate-pulse" : "")
      }
      title={`${move.agent?.name || "Automação"} · ${move.from} → ${move.to}`}
    >
      <MoveLine move={move} />
    </div>
  );
}

export function AgentMoves({
  leads,
  open,
}: {
  leads: MovingLead[];
  open: (id: string) => void;
}) {
  const [show, setShow] = useState(false);
  const ids = useContext(LiveMoves);
  const all = agentTimeline(leads);
  const recent = all.filter((m) => ids.includes(m.id));
  const latest = recent[0] ?? all[0];
  if (!latest) return null;
  return (
    <>
      <button
        type="button"
        className="flex w-full min-w-0 items-center justify-between gap-2 rounded-xl border border-border bg-brand-tint px-3 py-2 text-left text-xs text-brand-text hover:underline"
        onClick={() => setShow(true)}
      >
        <span className="flex min-w-0 items-center gap-2">
          <Sparkles size={16} className="shrink-0" aria-hidden />
          <span role="status" aria-live="polite" className="truncate">
            <strong>
              {recent.length ? "Agora" : "Última automação"} ·{" "}
              {latest.agent?.name || "Automação"}
            </strong>{" "}
            moveu {latest.customer} de {latest.from} para {latest.to}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1 font-semibold">
          <History size={15} aria-hidden />
          Histórico
        </span>
      </button>
      {show && (
        <CrmDialog
          title="Movimentações automáticas"
          description="Avanços automáticos entre as cinco últimas mudanças de etapa de cada negociação filtrada."
          icon={History}
          onClose={() => setShow(false)}
        >
          <div className="divide-y divide-border">
            {all.map((m) => (
              <button
                type="button"
                className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-3 text-left hover:bg-brand-tint"
                key={m.id}
                onClick={() => {
                  setShow(false);
                  open(m.leadId);
                }}
              >
                <span className="grid min-w-0 gap-2">
                  <strong className="break-words text-sm">{m.customer}</strong>
                  <MoveLine move={m} full />
                </span>
                <ArrowUpRight size={16} className="shrink-0" aria-hidden />
              </button>
            ))}
          </div>
        </CrmDialog>
      )}
    </>
  );
}
