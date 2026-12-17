"use client";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  CircleAlert,
  MinusCircle,
  RefreshCw,
  Stethoscope,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Action, Check, Report } from "@/lib/agent-diagnostics";
import type { Agent, Team } from "@/lib/agent-team";
import { Portrait } from "./portrait";
import { box, field, muted, row, stamp } from "./team-ui";

const labels: Record<Action, string> = {
  provider: "Configurar IA",
  funnels: "Configurar funis",
  profile: "Perfil geral",
  agent: "Editar agente",
  channels: "Canais e regras",
  accounts: "Ver conexões",
  transfers: "Transferências",
  lab: "Laboratório",
  calendar: "Configurar agenda",
  finance: "Configurar Asaas",
  knowledge: "Conhecimento",
  modules: "Ver módulos",
  library: "Ver biblioteca",
  team: "Meus agentes",
};
const settings: Partial<Record<Action, string>> = {
  provider: "ai",
  funnels: "funnels",
  accounts: "channels",
  finance: "asaas",
  calendar: "calendar",
  modules: "modules",
};
type Props = {
  team: Team;
  draft: boolean;
  revision: number;
  go: (n: number) => void;
  edit: (a: Agent) => void;
  library: () => void;
  agents?: () => void;
  certificates?: Record<string, string>;
  criticalToken?: string;
};

export function Diagnostics({
  team,
  draft,
  revision,
  go,
  edit,
  library,
  agents,
  certificates,
  criticalToken,
}: Props) {
  const [selected, select] = useState("");
  const [result, show] = useState<Report>();
  const [error, say] = useState("");
  const [refresh, reload] = useState(0);
  const [only, filter] = useState(false);
  const current = team.agents.find((a) => a.id === selected) ?? team.agents[0];
  useEffect(() => {
    const abort = new AbortController();
    show(undefined);
    say("");
    void (async () => {
      try {
        const res = await fetch("/api/agent/diagnostics", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            config: team,
            revision,
            certificates,
            criticalToken,
          }),
          signal: abort.signal,
        });
        if (!res.ok) {
          if (!abort.signal.aborted)
            say(
              res.status === 409
                ? "A central mudou em outra sessão. Revise o rascunho antes de recarregar a página."
                : res.status === 422
                  ? "Verifique os campos obrigatórios do rascunho."
                  : "Não foi possível consultar o diagnóstico.",
            );
          return;
        }
        const report = (await res.json()) as Report;
        if (!abort.signal.aborted) show(report);
      } catch {
        if (!abort.signal.aborted)
          say("Não foi possível consultar o diagnóstico.");
      }
    })();
    return () => abort.abort();
  }, [team, revision, certificates, criticalToken, refresh]);
  function open(action: Action) {
    if (action === "team") return agents ? agents() : go(0);
    if (action === "library") return library();
    if (action === "agent" && current) return edit(current);
    const page = (
      {
        channels: 1,
        transfers: 2,
        lab: 3,
        knowledge: 10,
        profile: 6,
      } as Partial<Record<Action, number>>
    )[action];
    if (page !== undefined) go(page);
  }
  function list(items: Check[]) {
    const filtered = only ? items.filter((x) => x.status === "review") : items;
    return filtered.length ? (
      <ul className="divide-y">
        {filtered.map(({ title, detail, status, action }) => {
          const Icon =
            status === "ok"
              ? CheckCircle2
              : status === "review"
                ? CircleAlert
                : MinusCircle;
          const path = settings[action];
          const css =
            "inline-flex items-center gap-1 rounded-lg px-2 py-2 text-xs font-semibold text-brand-text hover:bg-brand-tint focus-visible:outline";
          return (
            <li
              key={title}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3"
            >
              <div className="min-w-0 flex-[1_1_240px]">
                <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                  {title}
                  <span
                    className={
                      "inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium " +
                      (status === "ok"
                        ? "bg-brand-tint text-brand-text"
                        : status === "review"
                          ? "bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-100"
                          : "bg-background text-text-2")
                    }
                  >
                    <Icon size={14} />
                    {status === "ok"
                      ? "Configurado"
                      : status === "review"
                        ? "Revisar"
                        : "Opcional"}
                  </span>
                </div>
                <p className={muted + " mt-1 break-words"}>{detail}</p>
              </div>
              {path ? (
                <a
                  className={css}
                  href={"/settings/" + path}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={labels[action] + " em nova aba"}
                >
                  {labels[action]} <ArrowUpRight size={14} />
                </a>
              ) : (
                <button
                  type="button"
                  className={css}
                  onClick={() => open(action)}
                >
                  {labels[action]} <ArrowRight size={14} />
                </button>
              )}
            </li>
          );
        })}
      </ul>
    ) : (
      <p className={muted + " py-4"}>
        Nenhum item marcado para revisão neste bloco.
      </p>
    );
  }
  const rows = result?.agents.find((r) => r.id === current?.id)?.checks ?? [];
  const count = (items: Check[]) =>
    items.filter((i) => i.status === "review").length;
  return (
    <section className="space-y-3" aria-label="Diagnóstico dos agentes">
      <div className={box + " space-y-3"}>
        <div className={row}>
          <div className="flex items-center gap-2">
            <Stethoscope size={19} className="text-brand-text" />
            <h2 className="font-semibold">Diagnóstico da central</h2>
            <span className={stamp}>
              {draft
                ? "Rascunho"
                : revision
                  ? "Versão " + revision
                  : "Sem publicação"}
            </span>
          </div>
          <Button variant="outline" onClick={() => reload((v) => v + 1)}>
            <RefreshCw size={14} />
            Atualizar
          </Button>
        </div>
        <p className={muted}>
          {result?.simulator && "Ambiente de simulação. "}A conferência usa
          configurações salvas e o perfil em análise. Não chama provedores,
          envia mensagens ou altera permissões. Teste os canais antes de operar.
          Após ajustar as configurações em outra aba, clique em Atualizar.
        </p>
        {error ? (
          <p role="alert">{error}</p>
        ) : !result ? (
          <p role="status">Conferindo configurações…</p>
        ) : (
          <div className={row}>
            <label className="flex min-w-0 flex-wrap items-center gap-2 text-sm font-medium">
              {current && (
                <Portrait
                  policy={current.policy}
                  className="size-9 rounded-full"
                />
              )}
              Agente
              <select
                className={field + " max-w-full sm:w-72"}
                value={current?.id ?? ""}
                disabled={!current}
                onChange={(e) => select(e.target.value)}
              >
                {!current && <option value="">Nenhum agente instalado</option>}
                {team.agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} · {a.role} (
                    {count(
                      result.agents.find((r) => r.id === a.id)?.checks ?? [],
                    )}{" "}
                    a revisar)
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                className="size-4 accent-brand"
                type="checkbox"
                checked={only}
                onChange={(e) => filter(e.target.checked)}
              />
              Só itens para revisar ({count(result.base) + count(rows)})
            </label>
          </div>
        )}
      </div>
      {result && (
        <div className="grid items-start gap-3 xl:grid-cols-2">
          <div className={box}>
            <h3 className="font-semibold">Configuração geral</h3>
            {list(result.base)}
          </div>
          <div className={box}>
            <h3 className="break-words font-semibold">
              {current?.name ?? "Primeiro agente"}
            </h3>
            {current ? (
              list(rows)
            ) : (
              <div className="mt-3 space-y-3">
                <p className={muted}>
                  Escolha um perfil para conferir as permissões e os canais de
                  atendimento.
                </p>
                <Button onClick={library}>Ver biblioteca</Button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
