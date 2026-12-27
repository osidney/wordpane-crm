"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Cable,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FlaskConical,
  History,
  Gauge,
  Play,
  Sparkles,
  TrendingDown,
  TrendingUp,
  XCircle,
} from "lucide-react";
import { useEvents } from "@/components/use-events";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { GUIA_DEL_PAR_URL } from "@/lib/guia-del-par";

type Run = {
  id: string;
  status: "running" | "done" | "failed";
  score: number | null;
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
  delta: number | null;
};

type Hallazgo = {
  tipo: "alucinacion" | "fuera_de_kb" | "debio_escalar" | "tono";
  evidencia: string;
  sugerencia?: { pregunta: string; respuesta: string };
};

type Case = {
  id: string;
  persona: string;
  personaLabel: string;
  status: string;
  veredicto: "verde" | "amarillo" | "rojo" | null;
  hallazgos: Hallazgo[];
  transcript: { role: "cliente" | "agente" | "sistema"; text: string }[];
};

const VEREDICTO_LABELS = { verde: "Aprovados", amarillo: "Em atenção", rojo: "Reprovados" } as const;

const TIPO_LABELS: Record<Hallazgo["tipo"], string> = {
  alucinacion: "Alucinação",
  fuera_de_kb: "Fora da base de conhecimento",
  debio_escalar: "Deveria ter encaminhado para uma pessoa",
  tono: "Tom de voz",
};

export function LabClient({back}:{back?:React.ReactNode}={}) {
  const [runs, setRuns] = useState<Run[]>([]);
  const [aiConfigured, setAiConfigured] = useState(true);
  // 036 — El Laboratorio prueba al agente conectado; sin él no hay a quién.
  const [brainConnected, setBrainConnected] = useState(true);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [detail, setDetail] = useState<{ run: Run; cases: Case[] } | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [launching, setLaunching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refetchRuns = useCallback(async () => {
    const res = await fetch("/api/lab/runs").catch(() => null);
    if (!res?.ok) return;
    const data = (await res.json()) as {
      runs: Run[];
      aiConfigured: boolean;
      brainConnected?: boolean;
    };
    setRuns(data.runs);
    setAiConfigured(data.aiConfigured);
    setBrainConnected(data.brainConnected !== false);
    if (!selectedRunId && data.runs[0]) setSelectedRunId(data.runs[0].id);
  }, [selectedRunId]);

  const refetchDetail = useCallback(async (runId: string) => {
    const res = await fetch(`/api/lab/runs/${runId}`).catch(() => null);
    if (!res?.ok) return;
    setDetail((await res.json()) as { run: Run; cases: Case[] });
  }, []);

  useEffect(() => {
    void refetchRuns();
  }, [refetchRuns]);

  useEffect(() => {
    if (selectedRunId) void refetchDetail(selectedRunId);
  }, [selectedRunId, refetchDetail]);

  useEvents({
    onLabRun: (data) => {
      setProgress(data.status === "running" ? data.progress : null);
      void refetchRuns();
      if (selectedRunId === data.runId || !selectedRunId) {
        setSelectedRunId(data.runId);
        void refetchDetail(data.runId);
      }
    },
  });

  async function launch() {
    setLaunching(true);
    setError(null);
    const res = await fetch("/api/lab/runs", { method: "POST" }).catch(() => null);
    setLaunching(false);
    if (!res) return;
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as {
        error?: { code?: string; message?: string };
      } | null;
      // 036 — El agente se desconectó desde que se abrió la pantalla: se
      // muestra el aviso completo en vez de un error suelto.
      if (data?.error?.code === "sin_cerebro") {
        setBrainConnected(false);
        return;
      }
      setError(data?.error?.message ?? "Não foi possível iniciar a avaliação");
      return;
    }
    const data = (await res.json()) as { runId: string };
    setSelectedRunId(data.runId);
    setProgress({ done: 0, total: 6 });
    void refetchRuns();
  }

  // 036 — Sin agente conectado, las corridas viejas se siguen pudiendo leer:
  // el aviso va arriba y solo se apaga el botón de correr.
  if (!aiConfigured && brainConnected) {
    return (
      <div className="mx-auto flex h-full wp-module-body flex-col gap-3 overflow-y-auto">
      {back}
        <Header running={false} launching={false} onLaunch={() => {}} disabled />
        <div className="rounded-2xl border border-brand-soft bg-brand-tint p-6 text-center sm:p-8">
          <Sparkles className="mx-auto mb-2 h-8 w-8 text-primary" />
          <p className="font-medium">
            Configure o provedor de IA para usar o laboratório
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
            A chave é usada pelo agente e pelo avaliador das conversas. Configure-a em{" "}
            <Link
              href="/settings/ai"
              className="font-medium text-brand-text underline underline-offset-2"
            >
              Configurações → IA
            </Link>{" "}
            e volte aqui.
          </p>
        </div>
      </div>
    );
  }

  const running = runs.some((r) => r.status === "running");

  return (
    <div className="mx-auto flex h-full wp-module-body flex-col gap-3 overflow-y-auto">
      {back}
      <Header
        running={running}
        launching={launching}
        onLaunch={() => void launch()}
        disabled={!brainConnected}
      />
      {error && <p className="px-4 pt-3 text-sm text-destructive sm:px-6">{error}</p>}

      {!brainConnected && (
        <div
          role="status"
          data-lab-sin-cerebro
          className="flex items-start gap-3 rounded-2xl border bg-subtle p-4"
        >
          <Cable aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-text-3" strokeWidth={1.7} />
          <div className="min-w-0 text-sm">
            <p className="font-semibold">Nenhum agente conectado</p>
            <p className="mt-0.5 leading-relaxed text-text-2">
              O laboratório avalia o agente que atende seus clientes. Ele conversa com clientes simulados e um avaliador analisa cada conversa. Conecte um agente para começar.{" "}
              <a
                href={GUIA_DEL_PAR_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-0.5 whitespace-nowrap font-medium text-brand-text underline underline-offset-2 hover:text-brand"
              >
                Como conectar
                <ArrowUpRight aria-hidden className="h-3.5 w-3.5" strokeWidth={1.8} />
              </a>
            </p>
          </div>
        </div>
      )}

      {running && progress && (
        <div className="rounded-2xl border bg-card p-4">
          <div className="mb-2 flex items-center justify-between text-sm">
            <span className="font-medium">Avaliando perfis…</span>
            <span className="text-muted-foreground">
              {progress.done} / {progress.total}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-secondary">
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${(progress.done / progress.total) * 100}%` }}
            />
          </div>
        </div>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[15rem_minmax(0,1fr)] xl:gap-6">
        <HistoryList
          runs={runs}
          selectedRunId={selectedRunId}
          onSelect={setSelectedRunId}
        />
        {detail ? (
          <Report detail={detail} onApplied={() => void refetchDetail(detail.run.id)} />
        ) : (
          <EmptyState
            icon={FlaskConical}
            className="rounded-lg border border-dashed p-10"
            title={runs.length === 0 ? "Nenhuma avaliação ainda" : "Selecione uma avaliação"}
            description={
              runs.length === 0
                ? brainConnected
                  ? "Execute a primeira avaliação com clientes simulados. O avaliador vai analisar cada conversa com seu agente."
                  : "Quando você conectar o agente, as avaliações aparecerão aqui."
                : "Abra uma avaliação no histórico para consultar o relatório."
            }
          />
        )}
      </div>
    </div>
  );
}

function Header({
  running,
  launching,
  onLaunch,
  disabled,
}: {
  running: boolean;
  launching: boolean;
  onLaunch: () => void;
  disabled: boolean;
}) {
  return (
    <PageHeader
      title="Laboratório"
      description="Ambiente de testes"
      icon={FlaskConical}
      variant="featured"
      actions={
        <Button size="sm" onClick={onLaunch} disabled={disabled || running || launching}>
          <Play className="size-4" aria-hidden />
          {running ? "Avaliação em andamento…" : "Executar avaliação"}
        </Button>
      }
    />
  );
}

function HistoryList({
  runs,
  selectedRunId,
  onSelect,
}: {
  runs: Run[];
  selectedRunId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <aside aria-label="Histórico de avaliações" className="min-w-0 rounded-2xl border bg-card p-3">
      <h2 className="mb-3 flex items-center gap-2 px-1 text-base font-semibold"><History size={17} className="text-brand-text" aria-hidden/>Histórico</h2>
      <div className="grid max-h-44 grid-cols-2 gap-2 overflow-y-auto pb-1 sm:grid-cols-3 lg:flex lg:max-h-[65vh] lg:flex-col">
      {runs.length === 0 && (
        <p className="text-xs text-muted-foreground">Nenhuma avaliação ainda.</p>
      )}
      {runs.map((run) => (
        <button
          key={run.id}
          aria-pressed={selectedRunId===run.id}
          onClick={() => onSelect(run.id)}
          className={`min-w-0 shrink-0 rounded-xl lg:min-w-36 border p-2.5 text-left lg:w-full transition-colors hover:bg-subtle ${
            selectedRunId === run.id ? "border-brand-soft bg-brand-tint" : "border-border bg-card"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between">
            <ScoreBadge run={run} />
            {run.delta !== null && run.delta !== 0 && (
              <span
                className={`flex items-center gap-0.5 text-xs font-medium ${
                  run.delta > 0 ? "text-success" : "text-destructive"
                }`}
              >
                {run.delta > 0 ? (
                  <TrendingUp className="h-3.5 w-3.5" />
                ) : (
                  <TrendingDown className="h-3.5 w-3.5" />
                )}
                {run.delta > 0 ? "+" : ""}
                {run.delta}
              </span>
            )}
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">
            {new Date(run.startedAt).toLocaleString("pt-BR", {
              day: "numeric",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </p>
        </button>
      ))}
    </div></aside>
  );
}

function ScoreBadge({ run }: { run: Run }) {
  if (run.status === "running") return <Badge variant="secondary">Em andamento…</Badge>;
  if (run.status === "failed") return <Badge variant="destructive">Falhou</Badge>;
  const score = run.score ?? 0;
  const variant = score >= 80 ? "success" : score >= 50 ? "warning" : "destructive";
  return <Badge variant={variant}>Pontuação {score}</Badge>;
}

function Report({
  detail,
  onApplied,
}: {
  detail: { run: Run; cases: Case[] };
  onApplied: () => void;
}) {
  const { run, cases } = detail;
  return (
    <div className="space-y-4">
      <Card className="rounded-2xl border-border shadow-none">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div><CardTitle>Relatório da avaliação</CardTitle><p className="mt-1 text-xs text-text-2">{new Date(run.startedAt).toLocaleString("pt-BR",{dateStyle:"long",timeStyle:"short"})}</p></div>
            {run.status!=="done" && <ScoreBadge run={run}/>}
          </div>
          {run.status === "failed" && (
            <p className="text-sm text-destructive">
              A avaliação falhou: {run.error ?? "erro desconhecido"}. Tente novamente.
            </p>
          )}
          {run.status === "done" && run.error && (
            <p className="text-sm text-warning-text">
              Sem resposta do agente: {run.error}
            </p>
          )}
        </CardHeader>
        {run.status === "done" && (
          <CardContent>
            <div className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
              <div className="rounded-xl border border-brand-soft bg-brand-tint p-3 text-brand-text"><span className="flex items-center gap-2 text-xs font-semibold"><Gauge size={16} aria-hidden/>Pontuação</span><p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">{run.score??"—"}<span className="ml-1 text-sm">/ 100</span></p></div>
              {(["verde", "amarillo", "rojo"] as const).map((v) => (
                <div key={v} className="rounded-xl border bg-card p-3">
                  <span className="flex items-center gap-2 text-xs font-semibold"><span aria-hidden className={"size-2 rounded-full "+(v==="verde"?"bg-success":v==="amarillo"?"bg-warning":"bg-destructive")}/>{VEREDICTO_LABELS[v]}</span>
                  <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums">
                    {cases.filter((c) => c.veredicto === v).length}
                  </p>

                </div>
              ))}
            </div>
            {cases.some((c) => c.status === "judge_failed") && (
              <p className="mt-3 text-xs text-warning-text">
                {cases.filter((c) => c.status === "judge_failed").length} caso(s) sem resultado válido do avaliador; excluídos da pontuação.
              </p>
            )}
            {cases.some((c) => c.status === "agent_failed") && (
              <p className="mt-3 text-xs text-warning-text">
                {cases.filter((c) => c.status === "agent_failed").length} caso(s) sem resposta do agente; excluídos da pontuação.
              </p>
            )}
          </CardContent>
        )}
      </Card>

      {cases.length>0 && <section className="min-w-0 overflow-hidden rounded-2xl border bg-card"><h2 className="border-b px-4 py-3 font-semibold">Cenários avaliados <span className="ml-1 text-xs text-text-2">{cases.length}</span></h2>
      {cases.map((c) => (
        <CaseCard key={c.id} testCase={c} onApplied={onApplied} />
      ))}</section>}
    </div>
  );
}

function CaseCard({ testCase, onApplied }: { testCase: Case; onApplied: () => void }) {
  const [open, setOpen] = useState(false);
  const c = testCase;
  const icon =
    c.veredicto === "verde" ? (
      <CheckCircle2 className="h-4 w-4 text-success" />
    ) : c.veredicto === "amarillo" ? (
      <AlertTriangle className="h-4 w-4 text-warning-text" />
    ) : c.veredicto === "rojo" ? (
      <XCircle className="h-4 w-4 text-destructive" />
    ) : (
      <AlertTriangle className="h-4 w-4 text-muted-foreground" />
    );

  return (
    <div className="border-b last:border-0">
      <div className="px-4 py-3">
        <button
          aria-expanded={open}
          className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          onClick={() => setOpen(!open)}
        >
          <span className="flex items-center gap-2 text-sm font-semibold">
            {icon}
            {c.personaLabel}
            {c.status === "judge_failed" && (
              <Badge variant="secondary">sem resultado</Badge>
            )}
            {c.status === "agent_failed" && (
              <Badge variant="secondary">o agente não respondeu</Badge>
            )}
          </span>
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            {c.veredicto && <Badge variant={c.veredicto==="verde"?"success":c.veredicto==="amarillo"?"warning":"destructive"}>{{verde:"Aprovado",amarillo:"Em atenção",rojo:"Reprovado"}[c.veredicto]}</Badge>}
            {c.hallazgos.length > 0 && `${c.hallazgos.length} ${c.hallazgos.length === 1 ? "observação" : "observações"}`}
            {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </span>
        </button>
      </div>
      {open && (
        <CardContent className="space-y-3">
          {c.hallazgos.map((h, i) => (
            <HallazgoCard key={i} hallazgo={h} caseId={c.id} index={i} onApplied={onApplied} />
          ))}
          <div className="rounded-md border bg-background p-3">
            <p className="mb-2 kicker">
              Transcrição
            </p>
            <div className="space-y-1.5 text-sm">
              {c.transcript.map((t, i) => (
                <p key={i}>
                  <span
                    className={
                      t.role === "cliente"
                        ? "text-info"
                        : t.role === "sistema"
                          ? "text-muted-foreground"
                          : "text-primary"
                    }
                  >
                    {t.role === "cliente"
                      ? "Cliente"
                      : t.role === "sistema"
                        ? "Sistema"
                        : "Agente"}
                    :
                  </span>{" "}
                  {t.text}
                </p>
              ))}
            </div>
          </div>
        </CardContent>
      )}
    </div>
  );
}

function HallazgoCard({
  hallazgo,
  caseId,
  index,
  onApplied,
}: {
  hallazgo: Hallazgo;
  caseId: string;
  index: number;
  onApplied: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [pregunta, setPregunta] = useState(hallazgo.sugerencia?.pregunta ?? "");
  const [respuesta, setRespuesta] = useState(hallazgo.sugerencia?.respuesta ?? "");
  const [applied, setApplied] = useState(false);
  const [saving, setSaving] = useState(false);

  async function apply() {
    setSaving(true);
    const res = await fetch("/api/lab/suggestions/apply", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ caseId, hallazgoIndex: index, pregunta, respuesta }),
    }).catch(() => null);
    setSaving(false);
    if (res?.ok) {
      setApplied(true);
      setEditing(false);
      onApplied();
    }
  }

  return (
    <div className="rounded-md border border-warning-soft bg-warning-tint p-3">
      <div className="flex items-center justify-between">
        <Badge variant="warning">{TIPO_LABELS[hallazgo.tipo]}</Badge>
        {hallazgo.sugerencia && !applied && !editing && (
          <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
            Adicionar à base de conhecimento
          </Button>
        )}
        {applied && (
          <span className="text-xs text-success">Adicionado à base de conhecimento ✓</span>
        )}
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        <span className="font-medium text-foreground">Evidência:</span>{" "}
        {hallazgo.evidencia}
      </p>
      {editing && hallazgo.sugerencia && (
        <div className="mt-3 space-y-2 rounded-md border bg-card p-3">
          <div className="space-y-1">
            <Label htmlFor={`sug-q-${caseId}-${index}`}>Pergunta</Label>
            <Input
              id={`sug-q-${caseId}-${index}`}
              value={pregunta}
              onChange={(e) => setPregunta(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`sug-a-${caseId}-${index}`}>Resposta</Label>
            <Textarea
              id={`sug-a-${caseId}-${index}`}
              rows={3}
              value={respuesta}
              onChange={(e) => setRespuesta(e.target.value)}
            />
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              onClick={() => void apply()}
              disabled={saving || !pregunta.trim() || !respuesta.trim()}
            >
              {saving ? "Salvando…" : "Salvar na base de conhecimento"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Cancelar
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
