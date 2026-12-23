"use client";
import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import type { RecoveryPreview, FollowupInput } from "@/lib/followup";
import { useState, useEffect } from "react";
import { ArrowUpRight, ChevronDown, RefreshCw, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { followupCommand } from "@/components/followup/command";
import { recoveryPlan, type Opportunity } from "@/lib/agent-opportunities";
import { box, field, Field, muted, row, stamp } from "./team-ui";

export function Opportunities() {
  const [items, set] = useState<Opportunity[]>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState(false);
  const [page, setPage] = useState(1),
    [more, hasMore] = useState(false);
  async function load(next = page) {
    if (busy) return;
    wait(true);
    fail(false);
    try {
      const response = await fetch("/api/agent/opportunities?page=" + next, {
        cache: "no-store",
      });
      if (!response.ok) throw Error();
      const data = await response.json();
      setPage(next);
      hasMore(data.more);
      set(data.items);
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
          Conversas ativas do funil, em ordem de urgência. Os pontos somam os
          sinais exibidos e não estimam a chance de venda. A consulta não envia
          mensagens.
        </p>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => load()}
        >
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
      {items && <Pages page={page} more={more} go={load} busy={busy} />}
    </details>
  );
}

export function Pages({
  page,
  more,
  go,
  busy,
}: {
  page: number;
  more: boolean;
  go: (page: number) => void;
  busy?: boolean;
}) {
  return page > 1 || more ? (
    <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3">
      <PageControls page={page}
        previous={<Button
        variant="outline"
        size="sm"
        disabled={busy || page === 1}
        onClick={() => go(page - 1)}
      ><PageLeft aria-hidden/><span>Anterior</span></Button>}
        next={<Button
        variant="outline"
        size="sm"
        disabled={busy || !more || page >= 10000}
        onClick={() => go(page + 1)}
      ><span>Próxima</span><PageRight aria-hidden/></Button>} />
    </div>
  ) : null;
}
export function Plan({ item }: { item: Opportunity }) {
  const [hours, setHours] = useState("24");
  const [mode, setMode] = useState("manual");
  const [busy, wait] = useState(false);
  const [saved, finish] = useState(false);
  const [error, fail] = useState("");
  const [preview, show] = useState<RecoveryPreview>(),
    [permit, allow] = useState(false);
  const [seq, reload] = useState(0);
  const auto = mode === "automatic";
  useEffect(() => {
    if (!auto) return;
    const ctrl = new AbortController();
    show(undefined);
    allow(false);
    fetch(
      "/api/agent/recovery?conversation=" +
        encodeURIComponent(item.conversation),
      { signal: ctrl.signal, cache: "no-store" },
    )
      .then(async (r) => {
        if (!r.ok) throw Error();
        const data = await r.json();
        if (!ctrl.signal.aborted) show(data);
      })
      .catch(() => {
        if (!ctrl.signal.aborted)
          show({ blocked: "Não foi possível consultar as permissões." });
      });
    return () => ctrl.abort();
  }, [auto, item.conversation, seq]);
  const base = recoveryPlan(
    item.conversation,
    Number(hours),
    auto ? "review" : mode,
  );
  const plan: FollowupInput | null = !auto
    ? base
    : base && permit && preview && "approval" in preview
      ? {
          ...base,
          title: ("Retomada comercial · " + preview.name).slice(0, 140),
          steps: [{ hours: Number(hours), mode: "automatic" }],
          recovery: { ...preview.approval, authorized: true },
        }
      : null;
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
          Retorno agendado.{" "}
          <a
            className="text-brand-text underline"
            href="/follow-up?guia=fila&escopo=equipe"
          >
            Acompanhar, pausar ou encerrar
          </a>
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
                onChange={(e) => {
                  allow(false);
                  setMode(e.target.value);
                  fail("");
                }}
              >
                <option value="manual">Ação da equipe</option>
                <option value="review">Rascunho de IA com revisão</option>
                <option value="automatic">
                  Agente da rota · envio automático
                </option>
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
                onChange={(e) => {
                  allow(false);
                  setHours(e.target.value);
                }}
              />
            </Field>
          </div>
          {auto ? (
            <div className="space-y-2 rounded-xl border bg-card p-3">
              {!preview ? (
                <p role="status">Conferindo autorização e rota…</p>
              ) : "blocked" in preview ? (
                <p role="status">{preview.blocked}</p>
              ) : (
                <>
                  <strong>
                    {preview.name} · v{preview.approval.revision}
                  </strong>
                  <p className={muted}>
                    O agente usará o histórico e poderá consumir créditos. O CRM
                    confere novamente o canal, a autorização e a rota no horário
                    de atendimento. Resposta, intervenção humana ou mudança de
                    etapa interrompem o retorno.
                  </p>
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={permit}
                      onChange={(e) => allow(e.target.checked)}
                    />
                    Autorizo um único envio automático para{" "}
                    {item.name || "este contato"}.
                  </label>
                </>
              )}
              <Button
                size="sm"
                variant="outline"
                disabled={!preview}
                onClick={() => {
                  allow(false);
                  reload(seq + 1);
                }}
              >
                Conferir novamente
              </Button>
            </div>
          ) : (
            <p className={muted}>
              Um único retorno para você revisar no Follow-up, sem envio
              automático.{" "}
              {mode === "review"
                ? "A geração do rascunho poderá consumir créditos."
                : ""}
            </p>
          )}
          {!base && <p role="alert">Escolha entre 1 e 720 horas inteiras.</p>}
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
