"use client";

import { directLabel, FlowDirect } from "./flow-direct";
import { FlowDocument } from "./flow-document";
import { useState } from "react";
import { ArrowDown, Copy, GitBranch, Play, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  route,
  tools,
  type Directory,
  type Option,
  type Rule,
  type Scene,
  type Team,
} from "@/lib/agent-team";
import {
  graphErrors,
  branchTools,
  graphSchema,
  type Graph,
  type GraphNode,
} from "@/lib/agent-graph";
import { entries, field, Field, muted, row, Select, stamp } from "./team-ui";

type Condition = Extract<GraphNode, { type: "condition" }>;
const fields = {
  leadPriority: "Prioridade da negociação",
  keywords: "Palavras da mensagem",
  city: "Cidade",
  hour: "Hora local",
  channel: "Conexão",
  funnel: "Funil de vendas",
  stage: "Etapa",
};
const priorities = entries({ alta: "Alta", media: "Média", baja: "Baixa" });
const human = { id: "human", name: "Equipe humana" };
const uid = () => crypto.randomUUID();
const branch = (id: string, yes: string, no: string): Condition => ({
  id,
  type: "condition",
  field: "leadPriority",
  value: "alta",
  yes,
  no,
});
export function initialGraph(agent: string): Graph {
  const entry = uid(),
    yes = uid(),
    no = uid();
  return {
    entry,
    nodes: [
      branch(entry, yes, no),
      { id: yes, type: "target", agent: "human" },
      { id: no, type: "target", agent },
    ],
  };
}

export function GraphEditor({
  graph,
  rule,
  team,
  options,
  change,
}: {
  graph: Graph;
  rule: Rule;
  team: Team;
  options: Directory;
  change: (next: Graph | undefined) => void;
}) {
  const [selection, pick] = useState(graph.entry);
  const [test, setTest] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [scene, setScene] = useState<Scene>({
    leadPriority: rule.leadPriority ?? "alta",
    text: "Gostaria de uma proposta.",
    city: rule.city ?? "",
    channel: rule.channel || options.channels[0]?.id || "test",
    hour: rule.from,
    stage: rule.stage,
    funnel: rule.funnel,
    previous: "",
  });
  const [tested, mark] = useState<{
    path: string[];
    agent: string;
    reason: string;
  }>();
  const { nodes, entry } = graph;
  const errors = graphErrors(graph, team.agents);
  const lookup = (id: string) => nodes.find((n) => n.id === id);
  const current = lookup(selection) ?? lookup(entry) ?? nodes[0]!;
  const known = {
    leadPriority: priorities,
    channel: options.channels,
    funnel: options.funnels,
    stage: options.stages.map((s) => ({
      ...s,
      name: [options.funnels.find((f) => f.id === s.funnel)?.name, s.name]
        .filter(Boolean)
        .join(" · "),
    })),
  };
  const choices = (key: Condition["field"]): Option[] | undefined =>
    key === "city" || key === "hour" || key === "keywords"
      ? undefined
      : known[key];
  const targets = [
    ...team.agents.map((a) => ({
      id: a.id,
      name: a.name + (a.enabled ? "" : " · Inativo"),
    })),
    human,
  ];
  const name = (id: string) =>
    targets.find((t) => t.id === id)?.name ?? "Indisponível";
  const number = (n: GraphNode) =>
    String(nodes.indexOf(n) + 1).padStart(2, "0");
  const describe = (n: GraphNode) =>
    n.type === "target"
      ? name(n.agent)
      : fields[n.field] +
        " · " +
        (choices(n.field)?.find((o) => o.id === n.value)?.name ??
          (n.value || "Definir valor")) +
        "?";
  const list = nodes.map((n) => ({
    id: n.id,
    name: number(n) + " · " + describe(n),
  }));
  const profile =
    current.type === "target"
      ? team.agents.find((a) => a.id === current.agent)
      : undefined;
  const available = branchTools.filter((t) => profile?.permissions.includes(t));
  const allowed = current.type === "target" ? current.allowTools : undefined;
  const canWait =
    available.includes("followup") &&
    (!allowed || allowed.includes("followup"));
  const used = new Set(
    nodes.flatMap((n) => (n.type === "condition" ? [n.field] : [])),
  );
  function simulate() {
    const activeRule: Rule = {
      ...rule,
      graph: graphSchema.parse(graph),
      agent: "human",
      enabled: true,
      channel: "",
      funnel: "",
      stage: "",
      from: 0,
      until: 24,
      leadPriority: undefined,
      city: "",
      keywords: "",
    };
    const decision = route(
      {
        ...team,
        enabled: true,
        channels: { [scene.channel]: "observe" },
        rules: [activeRule],
        links: [],
      },
      scene,
    );
    mark({
      agent: decision.agent?.id ?? "human",
      path: decision.graphRun?.path ?? [],
      reason: decision.reason,
    });
  }
  function commit(next: Graph, select = current.id) {
    change(next);
    mark(undefined);
    pick(select);
    setConfirm(false);
  }
  function update(next: GraphNode) {
    commit({
      ...graph,
      nodes: nodes.map((n) => (n.id === next.id ? next : n)),
    });
  }
  function remove() {
    const rest = nodes
      .filter((n) => n.id !== current.id)
      .map((n) =>
        n.type === "target"
          ? n
          : {
              ...n,
              yes: n.yes === current.id ? "" : n.yes,
              no: n.no === current.id ? "" : n.no,
            },
      );
    commit(
      { entry: entry === current.id ? "" : entry, nodes: rest },
      rest[0]!.id,
    );
  }
  function add(next: GraphNode) {
    commit({ ...graph, nodes: [...nodes, next] }, next.id);
  }
  function edit(id: string) {
    pick(id);
    mark(undefined);
    setTest(false);
    setConfirm(false);
  }
  const selected = current.type === "condition" ? current : undefined;
  const show = (node: GraphNode | undefined) => {
    if (!node) return <span className={muted}>Conectar bloco</span>;
    const active = tested?.path.includes(node.id);
    return (
      <button
        type="button"
        aria-pressed={!test && current.id === node.id}
        onClick={() => edit(node.id)}
        className={
          "mx-auto grid w-full max-w-64 min-w-0 gap-1 rounded-xl border bg-card p-3 text-center text-sm shadow-sm [overflow-wrap:anywhere] hover:border-brand-text " +
          (active || (!test && current.id === node.id)
            ? "border-brand-text ring-2 ring-brand-text/10"
            : "")
        }
      >
        <span className="text-xs font-semibold text-text-2">
          {number(node)} · {node.type === "condition" ? "Condição" : "Destino"}
        </span>
        <strong>{describe(node)}</strong>
        {node.type === "target" && node.direct && (
          <span className="text-xs text-brand-text">{directLabel(node.direct.action)}</span>
        )}
        {node.type === "target" && node.document && (
          <span className={muted}>PDF · Revisão humana</span>
        )}
        {node.type === "target" && node.waitMinutes != null && (
          <span className={muted}>Retorno em {node.waitMinutes} min</span>
        )}
      </button>
    );
  };
  const focus =
    selected ??
    nodes.find(
      (n): n is Condition =>
        n.type === "condition" && (n.yes === current.id || n.no === current.id),
    );
  const scenePatch = (part: Partial<Scene>) => {
    setScene({ ...scene, ...part });
    mark(undefined);
  };
  return (
    <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <section className="grid min-w-0 grid-cols-1 gap-4 rounded-xl border bg-subtle p-3 sm:p-4">
        <div className={row}>
          <h3 className="flex items-center gap-2 text-sm font-bold">
            <GitBranch size={16} />
            Fluxo de atendimento
          </h3>
          <span className={stamp}>{nodes.length} de 20 blocos</span>
        </div>
        <div className="rounded-xl border bg-background px-2 py-5 text-center [background-image:radial-gradient(var(--border)_1px,transparent_1px)] [background-size:16px_16px]">
          <button
            type="button"
            onClick={() => edit(entry)}
            className={stamp + " px-3 py-2"}
          >
            Mensagem recebida
          </button>
          <ArrowDown size={18} className="mx-auto my-1 text-brand-text" />
          {focus && focus.id !== entry && (
            <button
              type="button"
              className={muted + " mb-2 block w-full underline"}
              onClick={() => edit(entry)}
            >
              Voltar ao início
            </button>
          )}
          {show(focus ?? current)}
          {focus && (
            <>
              <div className="mx-auto h-5 w-px bg-brand-text" />
              <div className="mx-auto h-4 w-[calc(50%+4px)] rounded-t-xl border-x border-t border-brand-text" />
              <div className="grid grid-cols-2 gap-2">
                {(["yes", "no"] as const).map((k) => (
                  <div key={k} className="min-w-0">
                    <span className={stamp}>{k === "yes" ? "Sim" : "Não"}</span>
                    <div className="mx-auto h-3 w-px bg-brand-text" />
                    {show(lookup(focus[k]))}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
        <Select
          label="Bloco inicial"
          blank="Escolha um bloco"
          value={entry}
          options={list}
          set={(id) => commit({ ...graph, entry: id }, id || current.id)}
        />
        <p className={muted}>
          Selecione um bloco para editar. O fluxo é avaliado depois dos filtros
          de entrada da regra.
        </p>
        {errors.length > 0 && (
          <ul
            role="alert"
            className="grid gap-1 rounded-xl bg-destructive/5 p-3 text-xs text-destructive"
          >
            {Array.from(new Set(errors)).map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
      </section>
      <section className="grid min-w-0 grid-cols-1 gap-3 rounded-xl border bg-card p-3">
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-subtle p-1">
          {["Configurar", "Testar"].map((label, i) => (
            <button
              key={label}
              type="button"
              aria-pressed={test === !!i}
              className={
                "rounded-lg px-2 py-2 text-xs font-semibold " +
                (test === !!i
                  ? "bg-card text-brand-text shadow-sm"
                  : "text-text-2")
              }
              onClick={() => {
                setTest(!!i);
                setConfirm(false);
                mark(undefined);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        {test ? (
          <>
            <p className={muted}>
              Prévia local apenas das ramificações. Valide o atendimento
              completo no Laboratório.
            </p>
            {used.has("keywords") && (
              <Field label="Mensagem de teste">
                <input
                  className={field}
                  maxLength={4000}
                  value={scene.text}
                  onChange={(e) => scenePatch({ text: e.target.value })}
                />
              </Field>
            )}
            {used.has("city") && (
              <Field label="Cidade de teste">
                <input
                  className={field}
                  value={scene.city}
                  onChange={(e) => scenePatch({ city: e.target.value })}
                />
              </Field>
            )}
            {used.has("hour") && (
              <Select
                label="Hora local"
                options={Array.from({ length: 24 }, (_, i) => ({
                  id: String(i),
                  name: i + "h",
                }))}
                value={String(scene.hour)}
                set={(v) => scenePatch({ hour: Number(v) })}
              />
            )}
            {(["leadPriority", "channel", "funnel", "stage"] as const).map(
              (key) =>
                used.has(key) && (
                  <Select
                    key={key}
                    label={fields[key]}
                    value={scene[key] ?? ""}
                    blank="Não informada"
                    options={known[key]}
                    set={(v) =>
                      scenePatch(
                        key === "leadPriority"
                          ? {
                              leadPriority: (v ||
                                undefined) as Scene["leadPriority"],
                            }
                          : { [key]: v },
                      )
                    }
                  />
                ),
            )}
            <Button type="button" disabled={!!errors.length} onClick={simulate}>
              <Play size={15} />
              Simular caminho
            </Button>
            {tested && (
              <output className="grid gap-1 rounded-xl bg-brand-tint p-3 text-sm text-brand-text [overflow-wrap:anywhere]">
                <strong>{name(tested.agent)}</strong>
                {!tested.path.length ||
                tested.reason.startsWith("Destino indisponível") ? (
                  <p>{tested.reason}</p>
                ) : null}
                {tested.path.map((id) => {
                  const n = lookup(id);
                  return (
                    n && (
                      <button
                        type="button"
                        className="text-left text-xs underline"
                        key={id}
                        onClick={() => edit(id)}
                      >
                        {number(n)} · {describe(n)}
                        {n.type === "target" && n.direct && (
                          <span className="mt-1 block">
                            {directLabel(n.direct.action)} · {n.direct.reply}
                          </span>
                        )}
                      </button>
                    )
                  );
                })}
              </output>
            )}
          </>
        ) : (
          <>
            <Select
              label="Bloco em edição"
              options={list}
              value={current.id}
              set={edit}
            />
            {current.type === "condition" ? (
              <>
                <Select
                  label="Condição"
                  options={entries(fields)}
                  value={current.field}
                  set={(v) => {
                    const key = v as Condition["field"];
                    update({
                      ...current,
                      field: key,
                      value:
                        choices(key)?.[0]?.id ?? (key === "hour" ? "9-18" : ""),
                    });
                  }}
                />
                {choices(current.field) ? (
                  <Select
                    label="Valor da condição"
                    options={choices(current.field)!}
                    blank="Selecione"
                    value={current.value}
                    set={(v) => update({ ...current, value: v })}
                  />
                ) : (
                  <Field
                    label={
                      current.field === "hour"
                        ? "Hora ou intervalo · Ex. 9-18"
                        : current.field === "city"
                          ? "Nome da cidade"
                          : "Palavras separadas por vírgula"
                    }
                  >
                    <input
                      className={field}
                      value={current.value}
                      maxLength={current.field === "keywords" ? 500 : 180}
                      onChange={(e) =>
                        update({ ...current, value: e.target.value })
                      }
                    />
                  </Field>
                )}
                {(["yes", "no"] as const).map((k) => (
                  <Select
                    key={k}
                    label={k === "yes" ? "Se sim" : "Se não"}
                    blank="Conectar bloco"
                    options={list.filter((n) => n.id !== current.id)}
                    value={current[k]}
                    set={(id) => update({ ...current, [k]: id })}
                  />
                ))}
              </>
            ) : (
              <>
                <Select
                  label="Atendimento por"
                  options={targets}
                  value={current.agent}
                  set={(agent) =>
                    update({ id: current.id, type: "target", agent })
                  }
                />
                {profile && (
                  <FlowDirect
                    profile={profile}
                    allowed={allowed}
                    value={current.direct}
                    stages={known.stage.filter(
                      (s) =>
                        s.kind === "open" &&
                        s.id !== rule.stage &&
                        (!rule.funnel || s.funnel === rule.funnel),
                    )}
                    change={(direct) => update({ ...current, direct })}
                  />
                )}
                {profile && (
                  <details
                    key={current.id + "-" + profile.id}
                    className="rounded-xl border bg-subtle p-3"
                  >
                    <summary className="cursor-pointer text-xs font-semibold">
                      Ferramentas do bloco ·{" "}
                      {allowed === undefined
                        ? "Herdar perfil"
                        : allowed.length === 0
                          ? "Somente texto"
                          : allowed.length + " selecionadas"}
                    </summary>
                    <div className="mt-3 grid gap-2">
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={allowed !== undefined}
                          onChange={(e) =>
                            update({
                              ...current,
                              allowTools: e.target.checked
                                ? [...available]
                                : undefined,
                            })
                          }
                        />
                        Limitar ferramentas neste bloco
                      </label>
                      <p className={muted}>
                        {available.length
                          ? "Apenas ferramentas autorizadas no perfil. Desmarque todas para responder somente por texto."
                          : "Este perfil não possui ferramentas de ação autorizadas."}
                      </p>
                      {allowed !== undefined &&
                        available.map((t) => (
                          <label
                            className="flex items-center gap-2 text-sm"
                            key={t}
                          >
                            <input
                              type="checkbox"
                              disabled={
                                t === "followup" &&
                                current.waitMinutes != null &&
                                allowed.includes(t)
                              }
                              checked={allowed.includes(t)}
                              onChange={(e) =>
                                update({
                                  ...current,
                                  allowTools: available.filter((k) =>
                                    k === t
                                      ? e.target.checked
                                      : allowed.includes(k),
                                  ),
                                })
                              }
                            />
                            {tools[t]}
                          </label>
                        ))}
                      {allowed !== undefined && current.waitMinutes != null && (
                        <p className={muted}>
                          Desative o retorno programado antes de remover a
                          permissão de follow-up.
                        </p>
                      )}
                    </div>
                  </details>
                )}
                {profile && (available.includes("attachPdf") || current.document) && (
                  <FlowDocument
                    key={current.id + "-pdf-" + profile.id}
                    value={current.document}
                    allowed={available.includes("attachPdf") && (!allowed || allowed.includes("attachPdf"))}
                    change={document => update({ ...current, document })}
                  />
                )}
                {(canWait || current.waitMinutes != null) && (
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={current.waitMinutes != null}
                      onChange={(e) =>
                        update({
                          ...current,
                          waitMinutes: e.target.checked ? 1440 : undefined,
                          followup: e.target.checked ? "" : undefined,
                        })
                      }
                    />
                    Programar retorno
                  </label>
                )}
                {current.waitMinutes != null && (
                  <>
                    <Field label="Espera em minutos">
                      <input
                        type="number"
                        min={1}
                        max={43200}
                        className={field}
                        value={current.waitMinutes || ""}
                        onChange={(e) =>
                          update({
                            ...current,
                            waitMinutes: Number(e.target.value),
                          })
                        }
                      />
                    </Field>
                    <Field label="Retorno para revisão">
                      <textarea
                        className={field}
                        maxLength={500}
                        value={current.followup ?? ""}
                        onChange={(e) =>
                          update({ ...current, followup: e.target.value })
                        }
                      />
                    </Field>
                    <p className={muted}>
                      Após a resposta automática, o retorno fica para revisão da
                      equipe. Não há envio automático desse texto.
                    </p>
                  </>
                )}
                {current.agent !== "human" && !canWait && (
                  <p className={muted}>
                    Para programar um retorno, habilite Programar follow-up nas
                    permissões do agente e do bloco.
                  </p>
                )}
              </>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={nodes.length >= 20}
                onClick={() => add({ ...current, id: uid() })}
              >
                <Copy size={14} />
                Duplicar bloco
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={nodes.length === 1}
                onClick={remove}
              >
                <Trash2 size={14} />
                Remover bloco
              </Button>
            </div>
            <div className="grid gap-2 border-t pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={nodes.length >= 20}
                onClick={() => add(branch(uid(), "", ""))}
              >
                Adicionar condição
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={nodes.length >= 20}
                onClick={() =>
                  add({ id: uid(), type: "target", agent: "human" })
                }
              >
                Adicionar destino
              </Button>
              <p className={muted}>
                Conecte cada novo bloco a uma saída Sim ou Não, ou defina-o como
                início.
              </p>
            </div>
            {confirm ? (
              <div className={row}>
                <strong className="text-xs">Excluir todos os blocos?</strong>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setConfirm(false)}
                >
                  Manter
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  onClick={() => change(undefined)}
                >
                  Excluir
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="text-destructive"
                onClick={() => setConfirm(true)}
              >
                Remover ramificações
              </Button>
            )}
          </>
        )}
      </section>
    </div>
  );
}
