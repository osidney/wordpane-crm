"use client";

import { useEffect, useRef, useState } from "react";
import { Clock3, FlaskConical, Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { profileScenarios, specialties } from "@/lib/agent-expertise";
import { templates } from "@/lib/agent-catalog";
import {
  tools,
  type Directory,
  type Output,
  type Team,
} from "@/lib/agent-team";
import { labCost, templateCase, type LabCost } from "@/lib/template-lab";
import { Portrait } from "./portrait";
import type { CommercialEvidence } from "@/lib/agent-evidence";
import { CommercialEvidencePanel } from "./commercial-evidence";
import { box, field, Field, muted, row, stamp } from "./team-ui";

type Report = {
  reason?: string;
  state?: string;
  result?: Output;
  modelLabel?: string;
  score?: number | null;
  assessment?: string | null;
  commercial?: CommercialEvidence;
  cost?: LabCost;
  usage?: { input: number; output: number; calls: number };
  time: number;
  error?: string;
};

type Props = { team: Team; options: Directory; initialAgent?: string };

function Result({ report }: { report: Report }) {
  const { result, usage, score } = report;
  const action = result?.action;
  return (
    <div className="grid min-w-0 gap-2 border-t pt-3">
      <span className={muted}>
        Simulação · sem envio ao cliente ou execução de ações no CRM
      </span>
      {report.commercial && <CommercialEvidencePanel evidence={report.commercial} />}
      {result ? (
        <>
          <div className="rounded-xl bg-brand-tint p-3">
            <strong className="text-xs text-brand-text">
              Resposta simulada
            </strong>
            <p className="mt-1 whitespace-pre-wrap">{result.reply}</p>
            {action && action !== "none" && (
              <p className="mt-2 text-xs font-semibold">
                Ação sugerida ·{" "}
                {result.plan?.length
                  ? result.plan.map((step) => tools[step.action]).join(" → ")
                  : action === "human"
                    ? "Encaminhar à equipe"
                    : tools[action]}
              </p>
            )}
          </div>
          <div>
            <strong>
              {score == null
                ? "Avaliação indisponível"
                : "Avaliação da IA · " + score + "/100"}
            </strong>
            {report.assessment && <p>{report.assessment}</p>}
          </div>
        </>
      ) : (
        <p>
          {report.error ||
            (report.state === "human"
              ? "Direcionamento simulado para a equipe humana · " +
                report.reason
              : report.state === "failed"
                ? "Não foi possível gerar a resposta. Confira o provedor, o modelo e o orçamento."
                : report.reason || "Não houve resposta para este cenário.")}
        </p>
      )}
      <div className={"flex flex-wrap items-center gap-x-3 gap-y-1 " + muted}>
        <span className="flex items-center gap-1">
          <Clock3 size={13} />
          {(report.time / 1000).toLocaleString("pt-BR", {
            maximumFractionDigits: 1,
          })}{" "}
          s
        </span>
        {result && <span>{report.modelLabel}</span>}
        {!!usage?.calls && <span>{usage.input + usage.output} tokens</span>}
        <span
          className={
            report.cost?.pending ? "font-semibold text-foreground" : ""
          }
        >
          {labCost(report.cost)}
        </span>
      </div>
    </div>
  );
}

export function TemplateLab({ team, options, initialAgent }: Props) {
  const agents = team.agents.filter((a) =>
    a.policy?.specialty || templates.some((t) => t.slug === a.policy?.template),
  );
  const [selected, select] = useState(initialAgent);
  const profile = agents.find((a) => a.id === selected) ?? agents[0];
  const template = templates.find((t) => t.slug === profile?.policy?.template);
  const [reports, setReports] = useState<Record<number, Report>>({});
  const [active, setActive] = useState<number | null>(null);
  const lock = useRef<AbortController | null>(null);

  useEffect(() => {
    setReports({});
    setActive(null);
    return () => {
      lock.current?.abort();
      lock.current = null;
    };
  }, [team, profile?.id]);

  if (!profile)
    return (
      <section className={box}>
        <h3 className="font-semibold">Cenários dos modelos</h3>
        <p className={muted}>
          Escolha uma especialidade no perfil ou adicione um modelo da biblioteca à equipe para testar suas respostas
          aqui. Você pode usar o rascunho antes de publicar.
        </p>
      </section>
    );

  const scenarios = profileScenarios(profile, template?.scenarios);
  const related = options.channels.filter((c) =>
    team.rules.some((r) => r.agent === profile.id && r.channel === c.id),
  );

  async function run(indices: number[]) {
    if (!profile || lock.current) return;
    const ctrl = new AbortController();
    lock.current = ctrl;
    setReports((old) => {
      const kept = { ...old };
      for (const index of indices) delete kept[index];
      return kept;
    });
    try {
      for (const index of indices) {
        const scenario = scenarios[index];
        if (!scenario || ctrl.signal.aborted) break;
        setActive(index);
        const start = performance.now();
        const save = (report: Omit<Report, "time">) => {
          const time = performance.now() - start;
          if (!ctrl.signal.aborted)
            setReports((old) => ({ ...old, [index]: { ...report, time } }));
        };
        try {
          const response = await fetch("/api/agent/team", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(templateCase(profile, scenario, index)),
            signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(90000)]),
          });
          const data = await response.json();
          if (!response.ok) {
            save({
              error:
                data.error?.message ||
                "Falha ao simular. Confira o modelo e o provedor.",
            });
            break;
          }
          save(data);
          if (data.state === "failed") break;
        } catch {
          save({
            error:
              "Não foi possível concluir o teste. Verifique a conexão e o consumo antes de tentar novamente.",
          });
          break;
        }
      }
    } finally {
      if (lock.current === ctrl) {
        lock.current = null;
        setActive(null);
      }
    }
  }

  return (
    <section className={box + " grid gap-4"}>
      <div className={row}>
        <div>
          <span className={stamp}>
            <FlaskConical size={15} /> Simulação de perfil
          </span>
          <h3 className="mt-2 text-base font-bold">Cenários dos modelos</h3>
        </div>
        <div className="min-w-0 w-full sm:max-w-sm">
          <Field label="Agente da equipe">
            <select
              className={field}
              value={profile.id}
              disabled={active !== null}
              onChange={(e) => select(e.target.value)}
            >
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} · {a.role}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </div>
      <div className="grid gap-1 rounded-xl bg-subtle p-3">
        <div className="mb-1 flex min-w-0 items-center gap-3">
          <Portrait policy={profile.policy} className="size-12 rounded-xl" />
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <strong>
              {profile.name} · {profile.role}
            </strong>
            <p>{profile.policy?.goal || template?.focus}</p>
          </div>
        </div>
        {profile.policy?.specialty && <p className="text-sm">
          <strong>{specialties[profile.policy.specialty].label} · </strong>
          {specialties[profile.policy.specialty].method}
        </p>}
        <p className={muted}>
          O teste usa uma cópia isolada do perfil, mesmo se estiver desativado.
          Não valida horários, roteamento, integrações ou canais
          {related.length
            ? " (" + related.map((c) => c.name).join(", ") + ")"
            : ""}
          . Nenhuma ação é executada no atendimento e nenhuma mensagem é enviada
          ao cliente.
        </p>
        <p className={muted}>
          A geração e a avaliação usam o provedor configurado e podem consumir
          créditos. A nota é orientativa e não certifica a publicação.
          Interromper a fila não estorna chamadas em andamento.
        </p>
      </div>
      <div className={row}>
        <p role="status" className={muted}>
          {active === null
            ? Object.keys(reports).length +
              " de " +
              scenarios.length +
              " cenários com retorno"
            : "Simulando cenário " + (active + 1) + "…"}
        </p>
        {active === null ? (
          <Button onClick={() => void run(scenarios.map((_, i) => i))}>
            <Play size={14} /> Testar todos com IA ({scenarios.length})
          </Button>
        ) : (
          <Button variant="outline" onClick={() => lock.current?.abort()}>
            <Square size={14} /> Interromper testes
          </Button>
        )}
      </div>
      <div className="grid items-start gap-3 xl:grid-cols-2">
        {scenarios.map((s, i) => (
          <article
            key={s.text}
            className="grid min-w-0 gap-3 rounded-xl border p-4 [overflow-wrap:anywhere]"
          >
            <div className={row}>
              <strong>Cenário {i + 1}</strong>
              <Button
                variant="outline"
                disabled={active !== null}
                aria-label={"Testar cenário " + (i + 1) + " com IA"}
                onClick={() => void run([i])}
              >
                <Play size={14} />{" "}
                {active === i ? "Simulando…" : "Testar com IA"}
              </Button>
            </div>
            <p>“{s.text}”</p>
            <p className={muted}>
              <strong>Comportamento esperado</strong> · {s.expected}
            </p>
            {active !== i && reports[i] && <Result report={reports[i]} />}
          </article>
        ))}
      </div>
    </section>
  );
}
