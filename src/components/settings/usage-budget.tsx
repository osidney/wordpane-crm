"use client";
import { usePreference } from "./preference-editor";
import type { Budget } from "@/lib/settings-center";
import s from "./center.module.css";
const names = {
  limit: "Orçamento mensal (R$)",
  threshold: "Avisar ao atingir (%)",
  replies: "Resposta em texto",
  voice: "Resposta em áudio",
  transcripts: "Transcrição",
  summaries: "Resumo",
};
export function UsageBudget({
  initial,
  revision,
  counts,
}: {
  initial: Budget;
  revision: number;
  counts: Omit<Budget, "threshold" | "limit">;
}) {
  const { draft, change, bar, busy } = usePreference(
    { section: "budget", value: initial },
    revision,
  );
  if (draft.section !== "budget") return null;
  const b = draft.value;
  const keys = Object.keys(counts) as (keyof typeof counts)[];
  const total = keys.reduce((n, k) => n + counts[k] * b[k], 0);
  const percent = b.limit ? (total / b.limit) * 100 : 0;
  const missing = keys.some((k) => counts[k] > 0 && !b[k]);
  return (
    <>
      <div className={s.four}>
        {keys.map((k) => (
          <div key={k} className={s.metric}>
            <span>{names[k]}</span>
            <b>{counts[k]}</b>
          </div>
        ))}
      </div>
      <fieldset disabled={busy} className={s.box}>
        <h2>Estimativa mensal</h2>
        <p>
          Informe o custo médio em reais por operação. O aviso aparece nesta
          tela e não interrompe o atendimento. Confira o valor faturado no
          provedor.
        </p>
        <div className={s.row}>
          <b>
            {missing ? "Estimativa parcial" : "Custo estimado"} ·{" "}
            {total.toLocaleString("pt-BR", {
              style: "currency",
              currency: "BRL",
            })}
          </b>
          {b.limit > 0 && (
            <span
              role="status"
              className={s.tag + " " + (percent >= b.threshold ? s.warn : "")}
            >
              {percent.toFixed(1)}% do orçamento{" "}
              {percent >= b.threshold ? "· Limite de aviso atingido" : ""}
            </span>
          )}
        </div>
        <div className={s.grid}>
          {(Object.keys(names) as (keyof Budget)[]).map((k) => (
            <label key={k}>
              {names[k]}
              {keys.some((x) => x === k) ? " (R$)" : ""}
              <input
                type="number"
                min={0}
                step="any"
                value={Number.isNaN(b[k]) ? "" : b[k]}
                onChange={(e) =>
                  change({
                    ...draft,
                    value: { ...b, [k]: e.target.valueAsNumber },
                  })
                }
              />
            </label>
          ))}
        </div>
      </fieldset>
      {bar}
    </>
  );
}
