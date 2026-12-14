"use client";
import { useState, useMemo } from "react";
import { Search } from "lucide-react";
import type { Agent } from "@/lib/agent-team";
import { retrieveDocuments } from "@/lib/agent-retrieval";
import { Field, field, muted, stamp } from "./team-ui";

export function Retrieval({ agent }: { agent: Agent }) {
  const [query, set] = useState("");
  const results = useMemo(
    () => retrieveDocuments(agent, query),
    [agent, query],
  );
  if (!agent.policy?.documents?.length) return null;
  return (
    <section className="grid min-w-0 gap-3 rounded-xl border bg-subtle p-3">
      <div>
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Search size={16} className="text-brand-text" />
          Busca nas fontes do perfil
        </h3>
        <p className={muted + " mt-1"}>
          Veja até oito trechos selecionados pelas palavras da pergunta. A
          prévia é local e não consome créditos.
        </p>
      </div>
      <Field label="Pergunta de teste">
        <input
          type="search"
          className={field}
          placeholder="Ex. Qual é o prazo de entrega?"
          maxLength={4000}
          value={query}
          onChange={(e) => set(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.preventDefault();
          }}
        />
      </Field>
      {query.trim() && (
        <p role="status" className={muted}>
          {results.length
            ? results.length === 1
              ? "1 trecho selecionado"
              : results.length + " trechos por relevância"
            : "Nenhum trecho encontrado. Experimente outros termos."}
        </p>
      )}
      {!!results.length && (
        <ol className="grid max-h-80 min-w-0 gap-2 overflow-y-auto">
          {results.map((r, i) => (
            <li
              key={i}
              className="grid min-w-0 gap-2 rounded-xl border bg-card p-3 text-xs [overflow-wrap:anywhere]"
            >
              <b>
                {i + 1}. {r.source}
              </b>
              <p className="whitespace-pre-wrap leading-5">{r.part}</p>
              <div className="flex flex-wrap gap-1">
                {r.matched.map((t) => (
                  <span
                    key={t}
                    className={stamp + " min-w-0 max-w-full break-all"}
                  >
                    {t}
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
