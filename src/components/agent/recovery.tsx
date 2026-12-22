"use client";

import { askCrm } from "@/components/ui/ask-crm";
import Link from "next/link";
import { useState, useEffect } from "react";
import { CalendarClock, Plus, Trash2, Save, ArrowRight } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { StepFields } from "@/components/followup/step-fields";
import type { FollowupRule, FollowupStage } from "@/components/followup/types";
import { followupCommand } from "@/components/followup/command";
import {
  stepsSchema,
  isAutomaticFollowup,
  type FollowupStep,
} from "@/lib/followup";
import { box, row, stamp, grid, muted, Field, field, Select } from "./team-ui";

import type { RecoveryResult } from "@/server/followup/recovery-results";
type Data = {
  results: RecoveryResult[];
  enabled: boolean;
  stages: FollowupStage[];
  rules: FollowupRule[];
};
export function Recovery() {
  const [data, set] = useState<Data>();
  const [id, pick] = useState("");
  const [failure, fail] = useState("");
  const [epoch, reload] = useState(0);
  const [notice, notify] = useState("");
  const [busy, wait] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    fail("");
    fetch("/api/agent/recovery", { signal: ctrl.signal, cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const result: Data = await r.json();
        if (!ctrl.signal.aborted) set(result);
      })
      .catch(() => {
        if (!ctrl.signal.aborted)
          fail(
            "Não foi possível consultar as etapas. Confira o acesso ao funil e ao Follow-up.",
          );
      });
    return () => ctrl.abort();
  }, [epoch]);
  const stage = data?.stages.find((s) => s.id === id) ?? data?.stages[0];
  const rule = data?.rules.find((r) => r.stage_id === stage?.id);
  return (
    <section className={box + " space-y-4"}>
      <div className={row}>
        <div>
          <h2 className="flex items-center gap-2 font-semibold">
            <span className={stamp}>
              <CalendarClock size={16} />
            </span>
            Recuperação por etapa
          </h2>
          <p className={muted + " mt-1"}>
            Programe até três retornos para novas entradas na etapa. A sequência
            também aparece no construtor de follow-up.
          </p>
        </div>
        {data?.enabled && (
          <Link
            className={buttonVariants({ variant: "outline", size: "sm" })}
            href="/follow-up?guia=fila&escopo=equipe"
          >
            Fila de retornos <ArrowRight size={14} />
          </Link>
        )}
      </div>
      {failure ? (
        <div className={row}>
          <p role="alert">{failure}</p>
          <Button variant="outline" onClick={() => reload(epoch + 1)}>
            Tentar novamente
          </Button>
        </div>
      ) : !data ? (
        <p className={muted}>Buscando etapas…</p>
      ) : !data.enabled ? (
        <Link
          className={buttonVariants({ size: "sm" })}
          href="/settings/modules/followup"
        >
          Configurar módulo Follow-up
        </Link>
      ) : !stage ? (
        <p className={muted}>
          Crie uma etapa aberta no funil de vendas para programar retornos.
        </p>
      ) : (
        <>
          <div className={grid}>
            <Select
              label="Funil de vendas e etapa"
              options={data.stages.map((s) => ({
                id: s.id,
                name: s.funnel + " · " + s.name,
              }))}
              value={stage.id}
              set={(s) => {
                if (!busy) {
                  pick(s);
                  notify("");
                }
              }}
            />
            <div className="flex items-end gap-2 pb-2">
              <span className={stamp}>
                {rule?.active ? "Ativa" : rule ? "Desativada" : "Sem sequência"}
              </span>
              <span className={muted}>
                {data.rules.filter((r) => r.active).length} etapas ativas
              </span>
            </div>
          </div>
          {notice && (
            <p
              role="status"
              className="rounded-xl bg-brand-tint p-3 text-brand-text"
            >
              {notice}
            </p>
          )}
          <Results
            result={data.results?.find((r) => r.stage === stage.id)}
            refresh={() => reload(epoch + 1)}
            busy={busy}
          />
          <Editor
            key={stage.id + ":" + rule?.id}
            stage={stage}
            rule={rule}
            busy={busy}
            wait={wait}
            done={(msg) => {
              notify(msg);
              set(undefined);
              reload(epoch + 1);
            }}
          />
        </>
      )}
    </section>
  );
}

function Editor({
  stage,
  rule,
  busy,
  wait,
  done,
}: {
  stage: FollowupStage;
  rule?: FollowupRule;
  busy: boolean;
  wait: (v: boolean) => void;
  done: (v: string) => void;
}) {
  const [name, rename] = useState(
    rule?.name ?? ("Retorno · " + stage.name).slice(0, 140),
  );
  const [steps, update] = useState<FollowupStep[]>(
    rule?.steps ?? [{ mode: "review", hours: 24 }],
  );
  const [permit, allow] = useState(false),
    [error, fail] = useState("");
  const automatic = steps.some((s) => isAutomaticFollowup(s.mode));
  const unchanged =
    rule?.active &&
    name.trim() === rule.name &&
    JSON.stringify(steps) === JSON.stringify(rule.steps);
  async function save(disable = false) {
    if (busy) return;
    wait(true);
    fail("");
    try {
      if (disable && rule)
        await followupCommand({ op: "disable", rule: rule.id });
      else
        await followupCommand({
          op: "rule",
          id: rule?.id,
          stage: stage.id,
          funnel: stage.funnelId,
          title: name,
          steps,
        });
      done(
        disable
          ? "Sequência desativada."
          : "Sequência ativa para novas entradas na etapa.",
      );
    } catch (e) {
      fail(
        e instanceof Error
          ? e.message
          : "Confira a sequência e tente novamente.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <fieldset disabled={busy} className="min-w-0 space-y-3">
      <Field label="Nome da sequência">
        <input
          className={field}
          maxLength={140}
          value={name}
          onChange={(e) => rename(e.target.value)}
        />
      </Field>
      <div className="grid items-start gap-3 xl:grid-cols-[repeat(auto-fit,minmax(18rem,1fr))]">
        {steps.map((s, i) => (
          <div
            key={i}
            className="min-w-0 space-y-3 rounded-xl border bg-subtle p-3"
          >
            <div className={row}>
              <strong>Retorno {i + 1}</strong>
              {steps.length > 1 && (
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={"Remover retorno " + (i + 1)}
                  onClick={() => {
                    allow(false);
                    update(steps.filter((_, j) => i !== j));
                  }}
                >
                  <Trash2 size={15} />
                </Button>
              )}
            </div>
            <StepFields
              step={s}
              index={i}
              stacked
              onChange={(step) => {
                allow(false);
                update(steps.map((v, j) => (j === i ? step : v)));
              }}
            />
          </div>
        ))}
      </div>
      {steps.length < 3 && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            allow(false);
            update([...steps, { hours: 48, mode: "manual" }]);
          }}
        >
          <Plus size={15} />
          Adicionar retorno
        </Button>
      )}
      <p className={muted}>
        Cada prazo começa após a etapa anterior. A sequência termina com uma
        resposta, intervenção humana, mudança de etapa ou encerramento. Atribua
        um responsável à negociação ou à conversa.
      </p>
      {automatic && (
        <label className="flex items-start gap-2 rounded-xl border p-3">
          <input
            type="checkbox"
            className="mt-1"
            checked={permit}
            onChange={(e) => allow(e.target.checked)}
          />
          <span>
            Autorizo os envios automáticos desta sequência.
            <span className={"block " + muted}>
              O cliente precisa ter autorizado os retornos no Follow-up da
              conversa. O CRM verifica as permissões e o horário de atendimento
              antes do envio.
            </span>
          </span>
        </label>
      )}
      {error && (
        <p role="alert" className="text-danger-text">
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {rule?.active && (
          <Button
            variant="outline"
            onClick={async () => {
              if (
                (await askCrm({title:"Desativar sequência?", message:"Desativar a sequência e interromper os retornos pendentes da etapa?", confirmLabel:"Desativar sequência", tone:"warning"}))
              )
                void save(true);
            }}
          >
            Desativar sequência
          </Button>
        )}
        <Button
          disabled={
            !name.trim() ||
            unchanged ||
            !stepsSchema.safeParse(steps).success ||
            (automatic && !permit)
          }
          onClick={() => save()}
        >
          <Save size={15} />
          {busy
            ? "Salvando…"
            : rule?.active
              ? "Salvar alterações"
              : "Ativar sequência"}
        </Button>
      </div>
    </fieldset>
  );
}

function Results({
  result,
  refresh,
  busy,
}: {
  result?: RecoveryResult;
  refresh: () => void;
  busy: boolean;
}) {
  return (
    <section className="space-y-2 rounded-xl border p-3">
      <div className={row}>
        <h3 className="text-sm font-semibold">
          Retornos da etapa · últimos 30 dias
        </h3>
        <Button size="sm" disabled={busy} variant="outline" onClick={refresh}>
          Atualizar resultados
        </Button>
      </div>
      {!result ? (
        <p className={muted}>Nenhum retorno iniciado nesta etapa no período.</p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
            {(
              [
                ["Iniciados", result.started],
                ["Em curso", result.open],
                ["A revisar", result.attention],
                ["Interrompidos", result.stopped],
                ["Com envio", result.sent],
                ["Com resposta", result.replied],
                ["Com ganho", result.won],
              ] as const
            ).map(([label, n]) => (
              <div
                key={label}
                className={
                  "rounded-lg p-2 " +
                  (label === "Com ganho"
                    ? "bg-brand-tint text-brand-text"
                    : "bg-subtle")
                }
              >
                <dt className="text-xs">{label}</dt>
                <dd className="text-lg font-semibold tabular-nums">{n}</dd>
              </div>
            ))}
          </dl>
          <p className={muted}>
            Inclui retornos individuais e sequências iniciadas nesta etapa. Cada
            retorno conta uma vez por indicador. Respostas e ganhos após o envio
            são associados ao retorno mais recente, sem comprovar causa.
          </p>
        </>
      )}
    </section>
  );
}
