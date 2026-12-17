"use client";
import { useState } from "react";
import { ArrowUpRight, ChevronDown, RefreshCw, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { followupCommand } from "@/components/followup/command";
import { recoveryPlan, type Opportunity } from "@/lib/agent-opportunities";
import { box, field, Field, muted, row, stamp } from "./team-ui";

export function Opportunities() {
  const [items, set] = useState<Opportunity[]>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState(false);
  async function load() {
    if (busy) return;
    wait(true);
    fail(false);
    try {
      const response = await fetch("/api/agent/opportunities", {
        cache: "no-store",
      });
      if (!response.ok) throw Error();
      set((await response.json()).items);
    } catch {
      fail(true);
      set(undefined);
    } finally {
      wait(false);
    }
  }
  return (
    <details
      className={box + " group"}
      onToggle={(e) => {
        if (e.currentTarget.open && !items) void load();
      }}
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
        <span className={stamp + " p-2"}>
          <Target size={17} />
        </span>
        <span className="min-w-0 flex-1">
          <strong className="block">Prioridades comerciais</strong>
          <span className={muted}>
            Negociações em aberto que merecem atenção da equipe.
          </span>
        </span>
        <ChevronDown size={17} className="shrink-0 group-open:rotate-180" />
      </summary>
      <div className={row + " mt-4 border-t pt-4"}>
        <p className={muted + " max-w-2xl"}>
          Até 20 conversas ativas do funil, em ordem de urgência. Os pontos
          somam os sinais exibidos e não estimam a chance de venda. Nenhuma
          mensagem é enviada.
        </p>
        <Button size="sm" variant="outline" disabled={busy} onClick={load}>
          <RefreshCw size={14} className={busy ? "animate-spin" : ""} />
          {busy ? "Atualizando…" : "Atualizar"}
        </Button>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          Não foi possível consultar as negociações. Tente atualizar novamente.
        </p>
      )}
      {items?.length === 0 && (
        <p className="mt-4 rounded-xl bg-subtle p-4 text-sm">
          Nenhuma negociação com sinais de urgência.
        </p>
      )}
      <ol className="mt-3 max-h-96 divide-y overflow-auto">
        {items?.map((o) => (
          <li key={o.conversation} className={row + " py-4 pr-1"}>
            <div className="min-w-0 flex-1 basis-72">
              <div className="flex flex-wrap items-center gap-2">
                <span className={stamp}>{o.score} pts</span>
                <strong className="text-sm [overflow-wrap:anywhere]">
                  {o.name || "Contato"}
                </strong>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {o.reasons.map((reason) => (
                  <span
                    key={reason}
                    className="rounded-lg bg-subtle px-2 py-1 text-xs text-text-2"
                  >
                    {reason}
                  </span>
                ))}
              </div>
              <p className="mt-2 text-sm">{o.suggestion}</p>
              <Plan item={o} />
            </div>
            <a
              href={"/inbox?conversation=" + encodeURIComponent(o.conversation)}
              className={stamp + " px-3 py-2 hover:underline"}
            >
              Abrir conversa
              <ArrowUpRight size={14} />
            </a>
          </li>
        ))}
      </ol>
    </details>
  );
}

function Plan({ item }: { item: Opportunity }) {
  const [hours, setHours] = useState("24");
  const [mode, setMode] = useState("manual");
  const [busy, wait] = useState(false);
  const [saved, finish] = useState(false);
  const [error, fail] = useState("");
  const plan = recoveryPlan(item.conversation, Number(hours), mode);
  async function schedule() {
    if (!plan || busy || saved) return;
    wait(true);
    fail("");
    try {
      await followupCommand(plan);
      finish(true);
    } catch (err) {
      fail(
        err instanceof Error
          ? err.message
          : "Confira a fila antes de tentar novamente.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <details className="mt-2 text-sm">
      <summary className="cursor-pointer font-medium text-brand-text">
        Planejar retorno · {item.stage}
      </summary>
      {saved ? (
        <p className={muted} role="status">
          Retorno agendado. Acompanhe na fila de Follow-up.
        </p>
      ) : (
        <fieldset
          className="mt-2 grid gap-3 rounded-xl bg-subtle p-3"
          disabled={busy}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Acompanhamento">
              <select
                className={field}
                value={mode}
                onChange={(e) => setMode(e.target.value)}
              >
                <option value="manual">Ação da equipe</option>
                <option value="review">Rascunho de IA com revisão</option>
              </select>
            </Field>
            <Field label="Prazo em horas">
              <input
                className={field}
                value={hours}
                type="number"
                min={1}
                max={720}
                step={1}
                onChange={(e) => setHours(e.target.value)}
              />
            </Field>
          </div>
          <p className={muted}>
            Um único retorno para você revisar no Follow-up, sem envio
            automático.{" "}
            {mode === "review"
              ? "A geração do rascunho poderá consumir créditos."
              : ""}
          </p>
          {!plan && <p role="alert">Escolha entre 1 e 720 horas inteiras.</p>}
          {error && (
            <p className="text-danger-text" role="alert">
              {error}
            </p>
          )}
          <Button
            className="justify-self-end"
            size="sm"
            disabled={!plan}
            onClick={schedule}
          >
            {busy ? "Agendando…" : "Agendar retorno"}
          </Button>
        </fieldset>
      )}
    </details>
  );
}
