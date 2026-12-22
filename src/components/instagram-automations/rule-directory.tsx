"use client";

import Link from "next/link";
import { useState, useRef, useEffect } from "react";
import {
  ChartNoAxesCombined,
  ChevronDown,
  ChevronRight,
  Download,
  GitBranch,
  Images,
  Info,
  MousePointerClick,
  PencilLine,
  Search,
  Settings2,
  Workflow,
} from "lucide-react";
import { StageBadge } from "@/components/pipeline/stage-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { instagramWorkspaceHref as base } from "@/lib/instagram-automations";
import type { InstagramStage } from "@/server/instagram/automation-store";
import { InstagramActionButton } from "./actions";

export function AccountMenu({ connected }: { connected: boolean }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function dismiss(e: Event) {
      if (
        ref.current?.open &&
        e.target instanceof Node &&
        !ref.current.contains(e.target)
      )
        ref.current.open = false;
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, []);
  return (
    <details
      ref={ref}
      className="relative"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.currentTarget.open = false;
          e.currentTarget.querySelector("summary")?.focus();
        }
      }}
    >
      <summary
        aria-label="Configurações do Instagram"
        className={buttonVariants({
          variant: "outline",
          size: "sm",
          className:
            "cursor-pointer list-none min-h-10 [&::-webkit-details-marker]:hidden",
        })}
      >
        <Settings2 size={16} />
        <span className="max-sm:sr-only">Configurações</span>
        <ChevronDown size={14} />
      </summary>
      <div className="absolute right-0 top-full z-30 mt-2 grid w-[min(17rem,74vw)] gap-1 rounded-xl border bg-card p-2 shadow-lg [&_a]:justify-start [&_button]:h-auto [&_button]:min-h-9 [&_button]:w-full [&_button]:justify-start [&_button]:whitespace-normal [&_button]:border-none [&_button]:text-left">
        <Link
          href="/settings/instagram"
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          Configurar conta
        </Link>
        {connected && (
          <InstagramActionButton
            action={{ action: "sync" }}
            label="Atualizar conexão de comentários"
            success="Inscrição de comentários atualizada."
          />
        )}
        <Link
          href="/settings/modules/instagram_automations"
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          Gerenciar módulo
        </Link>
      </div>
    </details>
  );
}

type Row = {
  id: string;
  name: string;
  keywords: string[];
  scope: string;
  stage?: InstagramStage;
  current: boolean;
  enabled: boolean;
  clicks?: number;
  downloads?: number;
};
const normalize = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR").trim();
const status = (r: Row) =>
  !r.current ? "Outra conexão" : r.enabled ? "Ativa" : "Inativa";
export function RuleDirectory({ rows }: { rows: Row[] }) {
  const [query, search] = useState(""),
    [filter, setFilter] = useState("");
  const q = normalize(query);
  const matches = rows.filter(
    (r) =>
      (!filter || status(r) === filter) &&
      (!q || [r.name, ...r.keywords].some((s) => normalize(s).includes(q))),
  );
  return (
    <section
      aria-label="Regras cadastradas"
      className="grid min-w-0 grid-cols-1 gap-3"
    >
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <h2 className="mr-auto flex items-center gap-2 text-lg font-bold tracking-tight max-md:w-full">
          Regras cadastradas{" "}
          <span aria-live="polite" className="wp-count">
            {matches.length}
          </span>
        </h2>
        {!!rows.length && (
          <>
            <label className="flex h-10 min-w-0 items-center gap-2 rounded-xl border bg-card px-3 focus-within:ring-2 focus-within:ring-brand max-sm:w-full">
              <Search className="shrink-0 text-muted-foreground" size={16} />
              <input
                type="search"
                aria-label="Buscar regra ou palavra-chave"
                placeholder="Buscar regra ou palavra-chave"
                className="min-w-0 flex-1 border-0 bg-transparent text-sm outline-none sm:w-56"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            <select
              aria-label="Situação da automação"
              className="h-10 min-w-0 rounded-xl border bg-card px-3 text-sm max-sm:w-full"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="">Todas as situações</option>
              <option>Ativa</option>
              <option>Inativa</option>
              <option>Outra conexão</option>
            </select>
          </>
        )}
      </div>
      {!matches.length ? (
        <div className="grid justify-items-center gap-3 rounded-2xl border border-dashed bg-card p-7 text-center">
          <Workflow className="text-brand-text" />
          <h3 className="font-bold">
            {rows.length
              ? "Nenhuma regra corresponde aos filtros"
              : "Crie sua primeira automação"}
          </h3>
          {rows.length ? (
            <Button
              variant="outline"
              type="button"
              onClick={() => {
                setFilter("");
                search("");
              }}
            >
              Limpar filtros
            </Button>
          ) : (
            <p className="text-sm text-muted-foreground">
              Responda aos comentários por Direct e registre o interesse no
              funil.
            </p>
          )}
        </div>
      ) : (
        <ul className="grid min-w-0 grid-cols-1 gap-3">
          {matches.map((r) => {
            const edit = base + "?regra=" + r.id;
            return (
              <li
                key={r.id}
                className="grid min-w-0 grid-cols-1 items-center gap-4 rounded-2xl border bg-card p-4 text-sm shadow-sm [overflow-wrap:anywhere] sm:p-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_12rem] xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_12rem_16rem]"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-tint text-brand-text">
                    <Workflow size={18} />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="min-w-0 text-base font-bold">
                        {r.current ? (
                          <Link href={edit} className="hover:underline">
                            {r.name}
                          </Link>
                        ) : (
                          r.name
                        )}
                      </h3>
                      <span
                        className={
                          "inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold " +
                          (!r.current
                            ? "bg-muted"
                            : r.enabled
                              ? "bg-brand-tint text-brand-text"
                              : "bg-warning-tint text-warning-text")
                        }
                      >
                        <span className="size-1.5 rounded-full bg-current" />
                        {status(r)}
                      </span>
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Images size={14} />
                      {r.scope}
                    </p>
                    <div
                      aria-label="Palavras-chave"
                      className="mt-2 flex flex-wrap gap-1.5"
                    >
                      {r.keywords.map((word, i) => (
                        <span
                          key={i}
                          className="min-w-0 rounded-lg bg-muted px-2 py-1 text-xs font-semibold"
                        >
                          {word}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-1 lg:grid">
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <GitBranch size={14} />
                    Funil de vendas
                  </span>
                  <div className="flex min-w-0 flex-wrap items-center gap-1 font-semibold">
                    {r.stage ? (
                      <>
                        <span className="min-w-0">{r.stage.funnel}</span>
                        <ChevronRight size={13} />
                        <StageBadge name={r.stage.name} color={r.stage.color} />
                      </>
                    ) : (
                      "Etapa indisponível"
                    )}
                  </div>
                </div>
                <dl className="grid grid-cols-2 gap-2 rounded-xl bg-muted p-3 lg:rounded-none lg:border-l lg:bg-transparent lg:py-0 lg:pr-0 [&_dd]:mt-1 [&_dd]:text-lg [&_dd]:font-bold [&_dt]:flex [&_dt]:items-center [&_dt]:gap-1 [&_dt]:text-xs [&_dt]:text-muted-foreground">
                  <div>
                    <dt>
                      <MousePointerClick size={13} />
                      Acessos
                    </dt>
                    <dd>{r.clicks?.toLocaleString("pt-BR") ?? "—"}</dd>
                  </div>
                  <div>
                    <dt>
                      <Download size={13} />
                      Downloads
                    </dt>
                    <dd>{r.downloads?.toLocaleString("pt-BR") ?? "—"}</dd>
                  </div>
                </dl>
                <div className="flex min-w-0 flex-wrap items-center justify-end gap-2 max-xl:col-span-full max-xl:border-t max-xl:pt-3 max-sm:[&_button]:min-h-10 max-sm:[&_a]:min-h-10 [&>div]:contents [&_p]:w-full">
                  {r.current && (
                    <Link
                      href={edit}
                      className={buttonVariants({
                        variant: "outline",
                        size: "sm",
                        className:
                          "border-brand-soft bg-brand-tint text-brand-text max-sm:flex-1",
                      })}
                    >
                      <PencilLine size={14} />
                      Editar
                    </Link>
                  )}
                  {(r.current || r.enabled) && (
                    <InstagramActionButton
                      action={{
                        action: "toggle",
                        id: r.id,
                        enabled: !r.enabled,
                      }}
                      intent={r.enabled ? "pause" : "activate"}
                      label={r.enabled ? "Pausar" : "Ativar"}
                      success={r.enabled ? "Regra pausada." : "Regra ativa."}
                    />
                  )}
                  <Link
                    aria-label={"Ver resultados de " + r.name}
                    title="Ver resultados"
                    href={
                      base + "?guia=resultados&periodo=30&automacao=" + r.id
                    }
                    className={buttonVariants({
                      variant: "outline",
                      size: "sm",
                      className: "px-2.5",
                    })}
                  >
                    <ChartNoAxesCombined size={16} />
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {!!matches.length && (
        <p className="flex items-start gap-2 text-xs leading-5 text-muted-foreground">
          <Info size={14} className="mt-0.5 shrink-0" />
          Acessos e downloads são acumulados por link único. Aberturas de anexos
          nativos não são contabilizadas.
        </p>
      )}
    </section>
  );
}
