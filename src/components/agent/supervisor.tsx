"use client";
import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { useState, useEffect } from "react";
import {
  ArrowUpRight,
  CheckCircle2,
  ClipboardCheck,
  GraduationCap,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import type { Team, Directory } from "@/lib/agent-team";
import type { SupervisorReport } from "@/lib/supervisor-report";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Field, Select, box, row, stamp, muted, field } from "./team-ui";
import { SupervisorSettings } from "./supervisor-settings";

type Incident = SupervisorReport["rows"][number];
type Props = { team: Team; options: Directory };
const url = "/api/agent/supervisor";
const localDate = (d: string) => d.slice(0, 10).split("-").reverse().join("/");
const tones = {
  alto: "bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200",
  médio: "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  baixo: "bg-brand-tint text-brand-text",
};
function Summary({ stats: s }: SupervisorReport) {
  const metrics = [
    [
      "Cobertura",
      s.total ? Math.round((100 * s.audited) / s.total) + "%" : "—",
      s.audited + " de " + s.total + " decisões",
    ],
    ["Risco alto", s.high, s.medium + " médio · " + s.low + " baixo"],
    ["Transferências", s.transfers, "Para a equipe"],
    ["Reincidências", s.repeats, "Risco médio ou alto na mesma conversa"],
    [
      "Resolução média",
      s.minutes == null
        ? "—"
        : s.minutes < 1
          ? "< 1 min"
          : Math.round(s.minutes) + " min",
      s.resolved + " resolvidas · " + s.paused + " com pausa",
    ],
  ] as const;
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
      {metrics.map(([title, value, hint], i) => (
        <div
          key={title}
          className={
            "min-w-0 rounded-xl border p-3 " +
            (i === 1 && s.high ? tones.alto : "bg-subtle")
          }
        >
          <span className="text-xs font-medium">{title}</span>
          <strong className="mt-1 block text-xl">{value}</strong>
          <p className="text-xs leading-4">{hint}</p>
        </div>
      ))}
    </div>
  );
}
export function Supervisor({ team, options }: Props) {
  const [settings, configure] = useState(false);
  const [filters, apply] = useState({
    period: "day",
    date: "",
    agent: "",
    channel: "",
  });
  const [page, go] = useState(0);
  const [seq, refresh] = useState(0);
  const [report, show] = useState<SupervisorReport>();
  const [error, warn] = useState("");
  const [notice, notify] = useState("");
  const [busy, wait] = useState(false);
  const [dialog, open] = useState<{
    item: Incident;
    op: "resolve" | "learn";
  }>();
  const [reason, write] = useState("");
  function filter(patch: Partial<typeof filters>) {
    apply({ ...filters, ...patch });
    go(0);
    notify("");
  }
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ ...filters, page: String(page) });
    for (const [k, v] of Object.entries(filters)) if (!v) query.delete(k);
    warn("");
    show(undefined);
    fetch(url + "?" + query, { signal: controller.signal, cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const data = await r.json();
        if (!controller.signal.aborted) show(data);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          warn(
            "Não foi possível carregar o relatório. Confira os filtros e tente atualizar.",
          );
      });
    return () => controller.abort();
  }, [filters, page, seq]);
  async function confirm() {
    if (!dialog || busy) return;
    wait(true);
    notify("");
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          op: dialog.op,
          id: dialog.item.id,
          ...(dialog.op === "resolve" ? { reason: reason.trim() } : {}),
        }),
      });
      if (!r.ok) {
        const body = await r.json();
        notify(
          body.error?.message ||
            "Confira o histórico antes de tentar novamente.",
        );
        return;
      }
      notify(
        dialog.op === "learn"
          ? "Sugestão encaminhada para Laboratório → Aprendizado."
          : "Resolução registrada no histórico.",
      );
      open(undefined);
      refresh((n) => n + 1);
    } catch {
      notify("Não foi possível confirmar a operação. Atualize o histórico.");
    } finally {
      wait(false);
    }
  }
  const learning = dialog?.op === "learn";
  return (
    <>
      <section className={box + " grid gap-4"}>
        <div className={row}>
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold">
              <span className={stamp}>
                <ShieldCheck size={17} />
              </span>
              Qualidade do atendimento
            </h2>
            <p className={muted + " mt-1"}>
              Para avaliar decisões manualmente, abra Resultados. Os relatórios
              ficam apenas no CRM.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => refresh((n) => n + 1)}
            >
              <RefreshCw size={14} />
              Atualizar
            </Button>
            <Button size="sm" onClick={() => configure(true)}>
              <SlidersHorizontal size={14} />
              Auditoria automática
            </Button>
          </div>
        </div>
        <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Select
            label="Período"
            value={filters.period}
            options={[
              { id: "day", name: "Diário" },
              { id: "week", name: "Semanal" },
            ]}
            set={(period) => filter({ period })}
          />
          <Field label="Data de referência">
            <input
              type="date"
              className={field + " max-w-full"}
              value={filters.date || report?.date || ""}
              onChange={(e) => filter({ date: e.target.value })}
            />
          </Field>
          <Select
            label="Agente"
            options={team.agents}
            blank="Todos os agentes"
            value={filters.agent}
            set={(agent) => filter({ agent })}
          />
          <Select
            label="Canal"
            options={options.channels}
            blank="Todos os canais"
            value={filters.channel}
            set={(channel) => filter({ channel })}
          />
        </div>
        {report ? (
          <>
            <div className={row}>
              <p className={muted}>
                {localDate(report.start)}
                {report.end !== report.start
                  ? " a " + localDate(report.end)
                  : ""}{" "}
                · {report.timezone}
              </p>
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  filter({ date: "", agent: "", channel: "", period: "day" })
                }
              >
                Voltar para hoje
              </Button>
            </div>
            <Summary {...report} />
          </>
        ) : (
          <p role="status" className={muted}>
            {error || "Carregando relatório…"}
          </p>
        )}
      </section>
      {settings && (
        <SupervisorSettings
          team={team}
          options={options}
          close={() => configure(false)}
        />
      )}
      {report && (
        <section className={box}>
          <h2 className="mb-3 flex items-center gap-2 font-bold">
            <span className={stamp}>
              <ClipboardCheck size={16} />
            </span>
            Histórico de avaliações
          </h2>
          {notice && !dialog && (
            <p role="status" className="my-3 rounded-xl border p-3">
              {notice}
            </p>
          )}
          {!report.rows.length && (
            <p className="rounded-xl border border-dashed bg-subtle p-5 text-center text-text-2">
              Nenhuma avaliação encontrada para os filtros selecionados.
            </p>
          )}
          {report.rows.map((t) => {
            const when = (iso: string) =>
              new Date(iso).toLocaleString("pt-BR", {
                dateStyle: "short",
                timeStyle: "short",
                timeZone: report.timezone,
              });
            return (
              <article
                className="grid min-w-0 gap-3 border-t py-4 [overflow-wrap:anywhere]"
                key={t.id}
              >
                <div className={row}>
                  <div className="min-w-0">
                    <strong>{t.label || "Equipe humana"}</strong>
                    <p className={muted}>
                      {options.channels.find((c) => c.id === t.channel)?.name ||
                        "Canal indisponível"}{" "}
                      · {when(t.created)} ·{" "}
                      {t.automatic ? "Automática" : "Manual"}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <span
                      className={
                        "rounded-lg px-2 py-1 text-xs font-semibold " +
                        tones[t.risk]
                      }
                    >
                      Risco {t.risk}
                    </span>
                    <span className={stamp}>
                      {t.resolved
                        ? "Resolvida"
                        : t.paused
                          ? "IA pausada"
                          : "Em análise"}
                    </span>
                  </div>
                </div>
                <div className="rounded-xl bg-subtle p-3">
                  <p className="mb-1 text-xs font-semibold">
                    {t.category} ·{" "}
                    {t.sent ? "Resposta enviada" : "Sem envio confirmado"}
                  </p>
                  <p>{t.finding}</p>
                  <p className={muted + " mt-1"}>{t.evidence}</p>
                  {t.recommendation && (
                    <p className="mt-2 border-t pt-2">
                      <strong>Recomendação</strong> · {t.recommendation}
                    </p>
                  )}
                </div>
                <p className={muted}>
                  Responsável · {t.responsible || "Sem responsável"}
                </p>
                {t.resolved && (
                  <div>
                    <p className={muted}>
                      Resolução · {t.reviewer || "Equipe"} · {when(t.resolved)}
                    </p>
                    <p>{t.resolution}</p>
                  </div>
                )}
                <div className={row}>
                  <a
                    className={stamp}
                    href={
                      "/inbox?conversation=" +
                      encodeURIComponent(t.conversation)
                    }
                  >
                    Abrir conversa <ArrowUpRight size={14} />
                  </a>
                  <div className="flex flex-wrap items-center gap-2">
                    {t.learned ? (
                      <span className={muted}>Na fila de aprendizado</span>
                    ) : (
                      t.recommendation &&
                      t.agent && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            notify("");
                            open({ item: t, op: "learn" });
                          }}
                        >
                          <GraduationCap size={15} />
                          Sugerir aprendizado
                        </Button>
                      )
                    )}
                    {!t.resolved && (
                      <Button
                        size="sm"
                        onClick={() => {
                          notify("");
                          write("");
                          open({ item: t, op: "resolve" });
                        }}
                      >
                        <CheckCircle2 size={14} />
                        {t.paused
                          ? "Resolver e retirar pausa"
                          : "Registrar resolução"}
                      </Button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
          {(page > 0 || report.more) && (
            <div className={row}>
              <PageControls page={page + 1}
                previous={<Button
                variant="outline"
                size="sm"
                disabled={!page}
                onClick={() => go(page - 1)}
              ><PageLeft aria-hidden/><span>Anterior</span></Button>}
                next={<Button
                size="sm"
                variant="outline"
                disabled={!report.more}
                onClick={() => go(page + 1)}
              ><span>Próxima</span><PageRight aria-hidden/></Button>} />
            </div>
          )}
        </section>
      )}
      {dialog && (
        <CrmDialog
          busy={busy}
          icon={learning ? GraduationCap : CheckCircle2}
          title={learning ? "Sugerir aprendizado" : "Registrar resolução"}
          onClose={() => {
            open(undefined);
            notify("");
          }}
          footer={
            <>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  open(undefined);
                  notify("");
                }}
              >
                Cancelar
              </Button>
              <Button
                disabled={busy || (!learning && reason.trim().length < 3)}
                onClick={confirm}
              >
                {learning ? "Encaminhar" : "Confirmar"}
              </Button>
            </>
          }
        >
          <p className="mb-3 break-words">
            {learning ? dialog.item.recommendation : dialog.item.finding}
          </p>
          {learning ? (
            <p className={muted}>
              A sugestão ficará disponível para revisão no Laboratório. As
              instruções do agente permanecem iguais.
            </p>
          ) : (
            <>
              {dialog.item.paused && (
                <p className={muted + " mb-3"}>
                  Ao confirmar, a pausa deste incidente será retirada. Outras
                  pausas continuam válidas.
                </p>
              )}
              <Field label="O que foi feito?">
                <textarea
                  className={field}
                  data-dialog-autofocus
                  rows={4}
                  value={reason}
                  onChange={(e) => write(e.target.value)}
                  maxLength={500}
                  placeholder="Descreva a ação tomada em pelo menos 3 caracteres."
                />
              </Field>
            </>
          )}
          {notice && (
            <p className="mt-2" role="alert">
              {notice}
            </p>
          )}
        </CrmDialog>
      )}
    </>
  );
}
