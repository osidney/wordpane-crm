"use client";
import { RefreshCw, Target } from "lucide-react";
import { useEffect, useState } from "react";
import type { Team, Agent } from "@/lib/agent-team";
import {
  compareTeams,
  orderBy,
  type Activity,
  type RankMetric,
  type Goals,
} from "@/lib/agent-ranking";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { box, row, field, muted, stamp } from "./team-ui";
import { Portrait } from "./portrait";
import { usePages } from "./pages";

type Report = { rows: Activity[]; from: string; to: string; timezone: string };
const metrics: Record<RankMetric, string> = {
  replies: "Respostas",
  wins: "Ganhos assistidos",
  seconds: "Tempo médio",
  conversion: "Conversão assistida",
};
const format = (value: number) =>
  value.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const goalKeys = ["replies", "wins", "seconds"] as const;
const displayDate = (iso: string) => iso.split("-").reverse().join("/");
export function AgentRanking({
  team,
  change,
}: {
  team: Team;
  change: (t: Team) => void;
}) {
  const [report, update] = useState<Report>();
  const [failed, fail] = useState(false);
  const [tick, refresh] = useState(0);
  const [metric, sort] = useState<RankMetric>("replies");
  const [editing, edit] = useState<Agent>();
  const [byTeams, view] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fail(false);
    update(undefined);
    void fetch("/api/agent/ranking", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const body = await res.json();
        if (!controller.signal.aborted) update(body);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => controller.abort();
  }, [tick]);
  const groups = compareTeams(team, report?.rows ?? []);
  const items = byTeams ? groups.teams : groups.agents;
  const pages = usePages([...items].sort(orderBy(metric)), "Ranking");
  return (
    <section className={box + " space-y-4"}>
      <div className={row}>
        <h2 className="flex items-center gap-2 font-semibold">
          <Target size={18} className="text-brand-text" />
          Metas mensais e desempenho
        </h2>
        <Button variant="outline" onClick={() => refresh((n) => n + 1)}>
          <RefreshCw size={14} />
          Atualizar
        </Button>
      </div>
      <div className={row}>
        <div className="flex flex-wrap gap-1 rounded-xl bg-background p-1">
          {["Agentes", "Equipes"].map((label, i) => (
            <Button
              key={label}
              variant="ghost"
              size="sm"
              aria-pressed={byTeams === !!i}
              className={byTeams === !!i ? "bg-brand-tint text-brand-text" : ""}
              onClick={() => {
                view(!!i);
                pages.jump(0);
              }}
            >
              {label}
            </Button>
          ))}
        </div>
        <label className="min-w-0 text-sm">
          Ordenar por
          <select
            className={field}
            value={metric}
            onChange={(e) => {
              sort(e.target.value as RankMetric);
              pages.jump(0);
            }}
          >
            {Object.entries(metrics).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>
      {failed ? (
        <p role="alert">
          Não foi possível consultar o ranking. Tente atualizar.
        </p>
      ) : !report ? (
        <p role="status">Consultando os indicadores…</p>
      ) : (
        <>
          <div className={muted}>
            <p>
              {displayDate(report.from)} a {displayDate(report.to)} ·{" "}
              {report.timezone}. A composição atual da equipe em análise é
              aplicada ao período. As metas se repetem a cada mês.
            </p>
            <p>
              Contamos turnos enviados fora de conversas de teste. O tempo médio
              vai da mensagem recebida ao envio e inclui espera por aprovação.
            </p>
            <p>
              A conversão considera leads movimentados no mês e o último
              resultado de ganho ou perda no período. Cada lead conta para o
              último agente que o moveu até esse resultado. Isso não comprova
              que ele causou a venda.
            </p>
            {byTeams && (
              <p>
                As equipes somam apenas integrantes exclusivos. Consulte os
                compartilhados em Agentes.
              </p>
            )}
          </div>
          {!items.length ? (
            <p>Sem {byTeams ? "equipes" : "agentes"} nesta configuração.</p>
          ) : !items.some((i) => i.replies || i.leads) ? (
            <p className={stamp}>
              Sem atividade registrada no período para esta seleção.
            </p>
          ) : null}
          <ul className="divide-y">
            {pages.items.map((item) => {
              const profile = "profile" in item ? item.profile : undefined;
              const goals = profile?.policy?.goals;
              return (
                <li
                  key={item.agent}
                  className="flex flex-wrap items-center gap-3 py-4"
                >
                  <div className="flex min-w-0 flex-[1_1_190px] items-center gap-2">
                    {profile && (
                      <Portrait
                        policy={profile.policy}
                        className="size-10 rounded-xl"
                      />
                    )}
                    <div className="min-w-0 break-words">
                      <strong className="text-sm">
                        {"name" in item ? item.name : profile?.name}
                      </strong>
                      <div className={muted}>
                        {"count" in item
                          ? item.count +
                            " exclusivos · " +
                            item.shared +
                            " compartilhados"
                          : item.shared
                            ? "Agente compartilhado"
                            : profile?.role}
                      </div>
                    </div>
                  </div>
                  <dl className="grid min-w-0 flex-[3_1_470px] grid-cols-2 gap-2 sm:grid-cols-4">
                    {(Object.keys(metrics) as RankMetric[]).map((key) => {
                      const goal =
                        key === "conversion" ? 0 : (goals?.[key] ?? 0);
                      const value = item[key];
                      const reached =
                        goal > 0 &&
                        value !== null &&
                        (key === "seconds" ? value <= goal : value >= goal);
                      return (
                        <div
                          key={key}
                          className={
                            "min-w-0 rounded-xl p-2 " +
                            (key === metric ? "bg-brand-tint" : "bg-background")
                          }
                        >
                          <dt className={muted}>{metrics[key]}</dt>
                          <dd className="break-words font-semibold">
                            {value === null
                              ? "—"
                              : format(value) +
                                (key === "seconds"
                                  ? " s"
                                  : key === "conversion"
                                    ? "%"
                                    : "")}
                            {goal > 0 ? (
                              <span
                                className={
                                  "block text-xs " +
                                  (reached ? "text-brand-text" : "text-text-2")
                                }
                              >
                                {reached ? "Atingida" : "Meta"} ·{" "}
                                {key === "seconds"
                                  ? "até " + goal + " s"
                                  : goal}
                              </span>
                            ) : key === "conversion" ? (
                              <span className={muted + " block"}>
                                {item.leads} leads
                              </span>
                            ) : null}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                  {profile && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => edit(profile)}
                    >
                      Editar metas
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
          {pages.nav}
        </>
      )}
      {editing && (
        <GoalsEditor
          agent={editing}
          close={() => edit(undefined)}
          save={(goals) => {
            change({
              ...team,
              agents: team.agents.map((a) =>
                a.id === editing.id
                  ? { ...a, policy: { ...a.policy, goals } }
                  : a,
              ),
            });
            edit(undefined);
          }}
        />
      )}
    </section>
  );
}
function GoalsEditor({
  agent,
  close,
  save,
}: {
  agent: Agent;
  close: () => void;
  save: (g: Goals | undefined) => void;
}) {
  return (
    <CrmDialog
      compact
      title="Metas mensais"
      description={agent.name}
      icon={Target}
      onClose={close}
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const goals = {
            replies: Number(data.get("replies")),
            wins: Number(data.get("wins")),
            seconds: Number(data.get("seconds")),
          };
          save(Object.values(goals).some(Boolean) ? goals : undefined);
        }}
      >
        <p className={muted}>
          Use zero para remover a meta. As metas acompanham o desempenho e não
          alteram o comportamento do agente. Publique o rascunho da central para
          mantê-las.
        </p>
        {goalKeys.map((key) => (
          <label className="block text-sm" key={key}>
            {key === "seconds" ? "Tempo médio máximo (segundos)" : metrics[key]}
            <input
              type="number"
              name={key}
              min={0}
              step={1}
              max={key === "seconds" ? 86400 : 1000000}
              required
              defaultValue={agent.policy?.goals?.[key] ?? 0}
              className={field}
            />
          </label>
        ))}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={close}>
            Cancelar
          </Button>
          <Button type="submit">Aplicar ao rascunho</Button>
        </div>
      </form>
    </CrmDialog>
  );
}
