"use client";
import { useState, useEffect } from "react";
import { Search } from "lucide-react";
import type { Agent } from "@/lib/agent-team";
import type { SourceHit } from "@/lib/agent-retrieval";
import { Field, field, muted, stamp } from "./team-ui";

export function Retrieval({ agent }: { agent: Agent }) {
  const [query, set] = useState("");
  const [semantic, mode] = useState(true);
  const [refresh, reload] = useState(0);
  const [output, show] = useState<{
    key: string;
    results: SourceHit[];
    error?: string;
  }>();
  const key = JSON.stringify({ agent, text: query.trim(), semantic });
  useEffect(() => {
    if (!query.trim()) {
      show(undefined);
      return;
    }
    const c = new AbortController();
    show(undefined);
    const timer = setTimeout(async () => {
      try {
        const r = await fetch("/api/agent/team/search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: key,
          signal: c.signal,
          cache: "no-store",
        });
        const data = await r.json();
        if (!c.signal.aborted)
          show(
            r.ok
              ? { key, results: data.results }
              : {
                  key,
                  error:
                    r.status === 429
                      ? "Aguarde um minuto antes de pesquisar novamente."
                      : "Confira o cadastro do agente e as permissões.",
                  results: [],
                },
          );
      } catch {
        if (!c.signal.aborted)
          show({
            key,
            error: "Falha ao pesquisar. Tente novamente.",
            results: [],
          });
      }
    }, 400);
    const focus = () => reload((n) => n + 1);
    window.addEventListener("focus", focus);
    return () => {
      window.removeEventListener("focus", focus);
      clearTimeout(timer);
      c.abort();
    };
  }, [key, query, refresh]);
  const current = output?.key === key ? output : undefined;
  const results = current?.results ?? [];
  return (
    <section className="grid min-w-0 gap-3 rounded-xl border bg-subtle p-3">
      <div>
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Search size={16} className="text-brand-text" />
          Busca nas fontes do perfil
        </h3>
        <p className={muted + " mt-1"}>
          Compare palavras e conceitos comerciais em português. A busca local
          mostra até oito trechos, sem consumir créditos. Fontes compartilhadas
          seguem as permissões do perfil publicado.
        </p>
      </div>
      <div
        className="flex flex-wrap items-center gap-1"
        role="group"
        aria-label="Modo de busca"
      >
        {["Palavras e conceitos", "Só palavras"].map((name, i) => (
          <button
            key={name}
            type="button"
            aria-pressed={semantic === (i === 0)}
            className={
              semantic === (i === 0)
                ? stamp
                : "rounded-lg px-2 py-1 text-xs text-text-2"
            }
            onClick={() => mode(i === 0)}
          >
            {name}
          </button>
        ))}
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
            if (e.key === "Enter") {
              e.preventDefault();
              reload((n) => n + 1);
            }
          }}
        />
      </Field>
      {query.trim() && (
        <p role="status" className={muted}>
          {!current
            ? "Buscando…"
            : (current.error ??
              (results.length
                ? results.length === 1
                  ? "1 trecho selecionado"
                  : results.length + " trechos por relevância"
                : "Nenhum trecho encontrado. Experimente outros termos."))}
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
                {i + 1}. {r.source} ·{" "}
                {r.id.startsWith("private:") ? "Perfil" : "v" + r.version} ·
                Trecho {r.chunk}
              </b>
              <p className="whitespace-pre-wrap leading-5">{r.part}</p>
              <div className="flex flex-wrap gap-1">
                {r.semantic.map((label) => (
                  <span key={"concept:" + label} className={stamp}>
                    Conceito · {label}
                  </span>
                ))}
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
