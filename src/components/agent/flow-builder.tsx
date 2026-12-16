"use client";

import { graphErrors } from "@/lib/agent-graph";
import { GraphEditor, initialGraph } from "./graph-editor";
import { reviewFlow } from "@/lib/agent-flow-review";
import { useMemo, useState } from "react";
import {
  TriangleAlert,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Bot,
  Clock3,
  GitBranch,
  GripVertical,
  Headset,
  MessageSquareText,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import type { Directory, Option, Rule, Team } from "@/lib/agent-team";
import { box, field, Field, grid, muted, row, Select, stamp } from "./team-ui";

function title(options: Option[], id: string) {
  return options.find((o) => o.id === id)?.name || "Indisponível";
}

const priorities = [
  { id: "alta", name: "Alta" },
  { id: "media", name: "Média" },
  { id: "baja", name: "Baixa" },
];
const human = { id: "human", name: "Equipe humana" };
const hour = (n: number) => String(n).padStart(2, "0") + "h";

export function FlowBuilder({
  team,
  change,
  options,
}: {
  team: Team;
  change: (next: Team) => void;
  options: Directory;
}) {
  const [branching, openBranches] = useState(false);
  const [draft, edit] = useState<Rule>();
  const [drag, highlight] = useState<number>();
  const [announcement, announce] = useState("");
  const [removing, confirmRemoval] = useState(false);
  const rules = [...team.rules].sort((a, b) => a.priority - b.priority);
  const diagnostics = useMemo(() => reviewFlow(team), [team]);
  const flagged = new Set(diagnostics.map((item) => item.ruleId)).size;
  const destinations = [...team.agents, human];
  const existing = draft && rules.some((r) => r.id === draft.id);
  function close() {
    edit(undefined);
    openBranches(false);
    confirmRemoval(false);
  }
  function patch(fields: Partial<Rule>) {
    if (draft) edit({ ...draft, ...fields });
  }
  function create() {
    edit({
      id: crypto.randomUUID(),
      agent: team.agents.find((a) => a.enabled)?.id ?? "human",
      priority: Math.min(999, (rules.at(-1)?.priority ?? 0) + 1),
      enabled: true,
      from: 0,
      until: 24,
      channel: "",
      funnel: "",
      stage: "",
      keywords: "",
    });
  }
  function save() {
    if (!draft) return;
    const next = {
      ...draft,
      city: draft.city?.trim(),
      keywords: draft.keywords.trim(),
    };
    change({
      ...team,
      rules: existing
        ? team.rules.map((r) => (r.id === next.id ? next : r))
        : [...team.rules, next],
    });
    close();
  }
  function move(from: number, to: number) {
    highlight(undefined);
    if (from === to || !rules[from] || !rules[to]) return;
    const next = [...rules];
    next.splice(to, 0, ...next.splice(from, 1));
    change({ ...team, rules: next.map((r, i) => ({ ...r, priority: i + 1 })) });
    announce(
      "Regra movida para a posição " + (to + 1) + " de " + rules.length + ".",
    );
  }
  const invalid =
    draft &&
    (!Number.isInteger(draft.priority) ||
    draft.priority < 1 ||
    draft.priority > 999
      ? "Escolha uma prioridade inteira entre 1 e 999."
      : draft.from === draft.until
        ? "Escolha horários diferentes. Para o dia inteiro, use 00h até 24h."
        : draft.graph
          ? graphErrors(draft.graph, team.agents)[0]
          : undefined);
  return (
    <section className={box} aria-label="Fluxo de atendimento">
      <div className={row}>
        <div className="flex min-w-0 items-center gap-2">
          <span className={stamp + " p-2"}>
            <GitBranch size={18} />
          </span>
          <div>
            <h2 className="font-semibold">Fluxo de atendimento</h2>
            <p className={muted}>
              {rules.filter((r) => r.enabled).length} de {rules.length} regras
              ativas
            </p>
          </div>
        </div>
        <Button type="button" onClick={create} disabled={rules.length >= 200}>
          <Plus size={16} />
          Nova regra
        </Button>
      </div>
      <p className={muted + " my-4"}>
        No primeiro contato, vale a primeira regra compatível. Arraste os blocos
        ou use as setas para redefinir as prioridades.
      </p>
      {flagged > 0 && (
        <div
          role="status"
          className="mb-4 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm"
        >
          <TriangleAlert
            size={17}
            className="mt-0.5 shrink-0 text-amber-700 dark:text-amber-400"
          />
          <div className="min-w-0">
            <strong>
              {flagged === 1
                ? "1 regra para revisar"
                : flagged + " regras para revisar"}
            </strong>
            <p className={muted}>
              Confira os avisos nos blocos antes de publicar. A análise
              considera a primeira mensagem do contato.
            </p>
          </div>
        </div>
      )}
      <p role="status" className="sr-only">
        {announcement}
      </p>
      <div className="flex items-center gap-2 text-sm font-semibold">
        <span className={stamp + " h-8 w-8 justify-center"}>
          <MessageSquareText size={16} />
        </span>
        Mensagem recebida
      </div>
      <ol className="ml-4 grid gap-3 border-l-2 border-dashed py-3 pl-3 sm:pl-6">
        {rules.map((r, i) => {
          const a = team.agents.find((agent) => agent.id === r.agent);
          const manual = r.agent === "human";
          const paused = !r.enabled || (!manual && !a?.enabled);
          const conditions = [
            r.channel && title(options.channels, r.channel),
            r.funnel && title(options.funnels, r.funnel),
            r.stage && title(options.stages, r.stage),
            r.city,
            r.leadPriority &&
              "Prioridade " + title(priorities, r.leadPriority).toLowerCase(),
          ].filter(Boolean);
          return (
            <li
              key={r.id}
              data-rule-pos={i}
              className={
                "relative min-w-0 rounded-xl border p-3 before:absolute before:top-6 before:right-full before:w-3 before:border-t sm:before:w-6 " +
                (drag === i ? "border-brand-text bg-brand-tint" : "bg-card")
              }
            >
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="flex h-9 touch-none cursor-grab items-center gap-1 rounded-lg bg-subtle px-2 text-xs font-semibold active:cursor-grabbing"
                  aria-label={"Mover regra " + (i + 1)}
                  title="Arraste ou use as setas do teclado"
                  onKeyDown={(e) => {
                    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                      e.preventDefault();
                      move(i, i + (e.key === "ArrowUp" ? -1 : 1));
                    }
                  }}
                  onPointerDown={(e) => {
                    if (e.button !== 0 || !e.isPrimary) return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    highlight(i);
                  }}
                  onPointerMove={(e) => {
                    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                    const target = document
                      .elementFromPoint(e.clientX, e.clientY)
                      ?.closest<HTMLElement>("[data-rule-pos]");
                    highlight(
                      target ? Number(target.dataset.rulePos) : undefined,
                    );
                  }}
                  onPointerUp={(e) => {
                    if (
                      e.currentTarget.hasPointerCapture(e.pointerId) &&
                      drag !== undefined
                    )
                      move(i, drag);
                  }}
                  onLostPointerCapture={() => highlight(undefined)}
                >
                  <GripVertical size={15} />
                  {r.priority}
                </button>
                <div className="min-w-0 flex-1 basis-40">
                  <strong className="block text-sm [overflow-wrap:anywhere]">
                    {r.keywords || "Qualquer mensagem"}
                  </strong>
                  <div
                    className={
                      muted +
                      " mt-1 flex flex-wrap items-center gap-x-2 [overflow-wrap:anywhere]"
                    }
                  >
                    <span className="inline-flex items-center gap-1">
                      <Clock3 size={13} />
                      {r.from === 0 && r.until === 24
                        ? "Dia inteiro"
                        : hour(r.from) + " até " + hour(r.until)}
                    </span>
                    <span>
                      {conditions.join(" · ") || "Todas as conexões com IA"}
                    </span>
                  </div>
                </div>
                <div className="flex min-w-0 items-center gap-2">
                  <ArrowRight size={16} className="shrink-0 text-text-2" />
                  <span
                    className={
                      paused
                        ? "flex items-center gap-1 rounded-lg bg-subtle p-2 text-xs font-semibold"
                        : stamp + " p-2"
                    }
                  >
                    {r.graph ? (
                      <GitBranch size={15} className="shrink-0" />
                    ) : manual ? (
                      <Headset size={15} className="shrink-0" />
                    ) : (
                      <Bot size={15} className="shrink-0" />
                    )}
                    <span className="[overflow-wrap:anywhere]">
                      {r.graph
                        ? r.graph.nodes.length + " blocos"
                        : title(destinations, r.agent)}
                      {!r.enabled ? " · Pausada" : paused ? " · Inativo" : ""}
                    </span>
                  </span>
                </div>
                <div className="ml-auto flex items-center">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={"Subir regra " + (i + 1)}
                    disabled={!i}
                    onClick={() => move(i, i - 1)}
                  >
                    <ArrowUp size={15} />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={"Descer regra " + (i + 1)}
                    disabled={i === rules.length - 1}
                    onClick={() => move(i, i + 1)}
                  >
                    <ArrowDown size={15} />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => edit(r)}
                  >
                    <Pencil size={13} />
                    Editar
                  </Button>
                </div>
              </div>
              {diagnostics
                .filter((item) => item.ruleId === r.id)
                .map((issue) => (
                  <div
                    key={issue.message}
                    className="mt-2 flex items-start gap-2 border-t pt-2 text-xs leading-5 [overflow-wrap:anywhere]"
                  >
                    <TriangleAlert
                      size={14}
                      aria-hidden="true"
                      className={
                        "mt-0.5 shrink-0 " +
                        (issue.severity === "error"
                          ? "text-destructive"
                          : "text-amber-700 dark:text-amber-400")
                      }
                    />
                    <span>
                      <strong>
                        {issue.severity === "error"
                          ? "Regra sem efeito. "
                          : "Atenção. "}
                      </strong>
                      {issue.message}
                    </span>
                  </div>
                ))}
            </li>
          );
        })}
        {!rules.length && (
          <li className="rounded-xl border border-dashed bg-subtle p-4 text-sm">
            Crie uma regra para encaminhar mensagens por intenção, horário ou
            dados do contato.
          </li>
        )}
      </ol>
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-subtle">
          <Headset size={16} />
        </span>
        <div>
          <strong className="text-sm">Equipe humana</strong>
          <p className={muted}>
            Assume quando nenhuma regra se aplica ou quando o cliente solicita
            atendimento humano.
          </p>
        </div>
      </div>
      {draft && (
        <CrmDialog
          wide={branching && !!draft.graph}
          icon={GitBranch}
          title={existing ? "Editar regra" : "Nova regra"}
          description="O canal precisa permitir IA para participar do fluxo."
          onClose={close}
          footer={
            removing ? (
              <div className={row + " rounded-xl border bg-subtle p-3 text-sm"}>
                Remover a regra do rascunho?
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => confirmRemoval(false)}
                  >
                    Manter
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    onClick={() => {
                      change({
                        ...team,
                        rules: team.rules.filter((r) => r.id !== draft.id),
                      });
                      close();
                    }}
                  >
                    Remover
                  </Button>
                </div>
              </div>
            ) : (
              <>
                {existing && (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="mr-auto text-destructive"
                    aria-label="Remover regra"
                    onClick={() => confirmRemoval(true)}
                  >
                    <Trash2 size={16} />
                  </Button>
                )}
                <Button type="button" variant="outline" onClick={close}>
                  Cancelar
                </Button>
                <Button type="button" disabled={!!invalid} onClick={save}>
                  Aplicar ao rascunho
                </Button>
              </>
            )
          }
        >
          <div className="grid min-w-0 gap-4">
            <div className="flex flex-wrap gap-1 rounded-xl bg-subtle p-1">
              <button
                type="button"
                aria-pressed={!branching}
                className={
                  "rounded-lg px-3 py-2 text-xs font-semibold " +
                  (!branching
                    ? "bg-card text-brand-text shadow-sm"
                    : "text-text-2")
                }
                onClick={() => openBranches(false)}
              >
                Entrada
              </button>
              <button
                type="button"
                aria-pressed={branching}
                className={
                  "inline-flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-semibold " +
                  (branching
                    ? "bg-card text-brand-text shadow-sm"
                    : "text-text-2")
                }
                onClick={() => {
                  if (!draft.graph)
                    patch({
                      graph: initialGraph(
                        draft.agent === "human"
                          ? (team.agents.find((a) => a.enabled)?.id ?? "human")
                          : draft.agent,
                      ),
                    });
                  openBranches(true);
                }}
              >
                <GitBranch size={14} />
                {draft.graph ? "Ramificações" : "Adicionar ramificações"}
              </button>
            </div>
            {branching && draft.graph ? (
              <GraphEditor
                graph={draft.graph}
                team={team}
                options={options}
                rule={draft}
                change={(graph) => {
                  patch({ graph });
                  if (!graph) openBranches(false);
                }}
              />
            ) : (
              <>
                <div className={grid}>
                  <Select
                    label={draft.graph ? "Agente de entrada" : "Destino"}
                    value={draft.agent}
                    options={destinations}
                    set={(agent) => patch({ agent })}
                  />
                  <Field label="Prioridade da regra">
                    <input
                      type="number"
                      min={1}
                      max={999}
                      className={field}
                      value={draft.priority || ""}
                      onChange={(e) =>
                        patch({ priority: Number(e.target.value) })
                      }
                    />
                  </Field>
                </div>
                {draft.graph && (
                  <p className={muted}>
                    A disponibilidade do agente de entrada define quando esta
                    regra pode atender. Escolha Equipe humana para usar somente
                    os horários da regra. As ramificações determinam o destino
                    final.
                  </p>
                )}
                <Field label="Intenções separadas por vírgula">
                  <input
                    className={field}
                    placeholder="Ex. preço, orçamento"
                    maxLength={500}
                    value={draft.keywords}
                    onChange={(e) => patch({ keywords: e.target.value })}
                  />
                </Field>
                <div className={grid}>
                  <Select
                    label="Conexão"
                    blank="Todas com IA"
                    value={draft.channel}
                    options={options.channels}
                    set={(channel) => patch({ channel })}
                  />
                  <Field label="Cidade do contato">
                    <input
                      className={field}
                      maxLength={180}
                      placeholder="Todas as cidades"
                      value={draft.city ?? ""}
                      onChange={(e) => patch({ city: e.target.value })}
                    />
                  </Field>
                  <Select
                    label="Funil de vendas"
                    blank="Todos os funis"
                    value={draft.funnel}
                    options={options.funnels}
                    set={(funnel) => patch({ funnel, stage: "" })}
                  />
                  <Select
                    label="Etapa"
                    blank="Todas as etapas"
                    value={draft.stage}
                    options={options.stages.filter(
                      (s) => !draft.funnel || s.funnel === draft.funnel,
                    )}
                    set={(stage) => patch({ stage })}
                  />
                  <Select
                    label="Prioridade da negociação"
                    blank="Qualquer prioridade"
                    options={priorities}
                    value={draft.leadPriority ?? ""}
                    set={(v) =>
                      patch({
                        leadPriority: (v || undefined) as Rule["leadPriority"],
                      })
                    }
                  />
                  <div className="grid grid-cols-2 gap-2">
                    {(["from", "until"] as const).map((k) => (
                      <Select
                        key={k}
                        label={k === "from" ? "Das" : "Até"}
                        value={String(draft[k])}
                        options={Array.from({ length: 24 }, (_, i) => {
                          const n = i + (k === "from" ? 0 : 1);
                          return { id: String(n), name: hour(n) };
                        })}
                        set={(v) => patch({ [k]: Number(v) })}
                      />
                    ))}
                  </div>
                </div>
                <p className={muted}>
                  Campos vazios não restringem o atendimento.
                </p>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={draft.enabled}
                    onChange={(e) => patch({ enabled: e.target.checked })}
                  />
                  Regra ativa
                </label>
              </>
            )}
            {invalid &&
              (!branching ||
                !draft.graph ||
                invalid !== graphErrors(draft.graph, team.agents)[0]) && (
                <p role="alert" className="text-sm text-destructive">
                  {invalid}
                </p>
              )}
          </div>
        </CrmDialog>
      )}
    </section>
  );
}
