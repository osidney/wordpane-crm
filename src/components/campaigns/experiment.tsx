"use client";

import { useState } from "react";
import { FlaskConical, Plus, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { compareExperiment, experimentGoals, variantName, type CampaignOutcomes, type ExperimentGoal, type VariantStats } from "@/lib/campaign-report";
import { formatMoneyCents } from "@/lib/money";
import { request } from "./types";

function useSuggestion<T>() {
  const [suggestion, setSuggestion] = useState<T>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function generate(payload: unknown) {
    if (pending) return;
    setPending(true);
    setError("");
    setSuggestion(undefined);
    try {
      setSuggestion(await request<T>("", payload));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível consultar a IA.");
    } finally {
      setPending(false);
    }
  }
  return { pending, error, suggestion, generate, clear: () => setSuggestion(undefined) };
}

export function VariationSuggestion({ body, goal, next, onAdd }: {
  body: string; goal: ExperimentGoal; next: number; onAdd: (message: string) => void;
}) {
  const { pending, error, suggestion, generate, clear } = useSuggestion<{ body: string; reason: string }>();
  return <div className="campaign-idea" aria-live="polite">
    <div className="campaign-heading">
      <small>A IA usa o texto de A sem a lista de contatos. Remova informações pessoais antes de pedir uma sugestão.</small>
      <Button type="button" size="sm" variant="outline" disabled={!body.trim() || pending}
        onClick={() => void generate({ op: "suggestVariation", body, goal })}>
        <Sparkles aria-hidden size={15} />{pending ? "Criando sugestão…" : "Sugerir variação com IA"}
      </Button>
    </div>
    {error && <p role="alert">{error}</p>}
    {suggestion && <>
      <p className="campaign-idea-text">{suggestion.body}</p>
      <p><strong>Hipótese do teste</strong> · {suggestion.reason}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={() => { onAdd(suggestion.body); clear(); }}>
          <Plus aria-hidden size={15} />Usar como variação {String.fromCharCode(64 + next)}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={clear}>Descartar</Button>
      </div>
    </>}
  </div>;
}

function NextTest({ id, goal }: { id: string; goal: ExperimentGoal }) {
  const { pending, error, suggestion, generate } = useSuggestion<{ observation: string; nextTest: string }>();
  return <div className="campaign-idea" aria-live="polite">
    <div className="campaign-heading">
      <small>A IA da empresa analisa apenas os totais por variação. A equipe decide o próximo teste.</small>
      <Button type="button" size="sm" variant="outline" disabled={pending}
        onClick={() => void generate({ op: "suggestNextTest", id, goal })}>
        <Sparkles size={15} aria-hidden />{pending ? "Analisando…" : "Analisar teste com IA"}
      </Button>
    </div>
    {error && <p role="alert">{error}</p>}
    {suggestion && <>
      <p><strong>Leitura da IA</strong> · {suggestion.observation}</p>
      <p><strong>Próximo teste</strong> · {suggestion.nextTest}</p>
    </>}
  </div>;
}

const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 2 });
export function ExperimentResults({ groups, outcomes, goal, id, canSuggest }: {
  groups: VariantStats[]; outcomes?: CampaignOutcomes; goal: ExperimentGoal; id: string; canSuggest: boolean;
}) {
  const [choice, setChoice] = useState<ExperimentGoal>(goal);
  const { rows, high, metric, leader } = compareExperiment(groups, outcomes, choice);
  const multiple = groups.length > 1;
  const missing = rows.reduce((n, row) => n + row.missing, 0);
  if (!rows.length || (!multiple && !outcomes)) return null;
  return <section className="campaign-panel campaign-experiment">
    <div className="campaign-heading">
      <div className="campaign-heading-identity">
        <span className="campaign-editor-icon" aria-hidden><FlaskConical /></span>
        <div>
          <h3>{multiple ? "Resultados do teste A/B" : "Resultados comerciais"}</h3>
          {multiple && <small>Objetivo original · {experimentGoals[outcomes ? goal : "replies"]}</small>}
        </div>
      </div>
      {multiple && outcomes && <div role="group" aria-label="Métrica do teste" className="campaign-segments">
        {(Object.keys(experimentGoals) as ExperimentGoal[]).map(key =>
          <button type="button" className="campaign-chip" key={key} aria-pressed={metric === key} onClick={() => setChoice(key)}>{experimentGoals[key]}</button>)}
      </div>}
    </div>
    <div className="campaign-experiment-grid">
      {rows.map(row => <article key={row.variant} className="campaign-experiment-card" data-leader={leader === row}>
        <div className="campaign-heading">
          <strong>{multiple ? variantName(row.variant) : "Campanha"}</strong>
          {leader === row && <span>Maior resultado observado</span>}
        </div>
        {multiple && <>
          <div>
            <strong className="campaign-experiment-value">{row.rate === null ? "—" :
              metric === "revenue" && outcomes ? formatMoneyCents(Math.round(row.rate), outcomes.currency) : percent.format(row.rate)}</strong>
            <small>{experimentGoals[metric]}</small>
          </div>
          <div className="campaign-experiment-track" aria-hidden><div style={{ width: (high ? (row.rate ?? 0) / high * 100 : 0) + "%" }} /></div>
        </>}
        <dl>
          <div><dt>Contatados</dt><dd>{row.contacted} de {row.recipients}</dd></div>
          <div><dt>Responderam</dt><dd>{row.replies}</dd></div>
          {outcomes && <>
            <div><dt>Vendas</dt><dd>{row.sales}</dd></div>
            <div><dt>Receita{row.missing ? " parcial" : ""}</dt><dd>{formatMoneyCents(row.cents, outcomes.currency)}</dd></div>
          </>}
        </dl>
      </article>)}
    </div>
    {multiple && <small>Comparação por contato com envio aceito. As barras são relativas ao maior resultado. Diferenças observadas podem ocorrer por acaso.</small>}
    {outcomes && <>
      <small>Receita corresponde ao valor atual dos negócios ganhos em {outcomes.currency}, independentemente do pagamento. Cada negócio conta uma vez, no último envio aceito sem falha da mesma negociação e contato nos 7 dias anteriores à primeira venda registrada, incluindo retornos e outras campanhas. Negócios reabertos ou com data estimada ficam de fora.</small>
      {missing > 0 && <small>{missing} venda(s) sem valor ou em outra moeda. A comparação por receita fica incompleta.</small>}
    </>}
    {multiple && canSuggest && rows.every(group => group.contacted > 0) &&
      <NextTest key={JSON.stringify([metric, rows])} id={id} goal={metric} />}
  </section>;
}
