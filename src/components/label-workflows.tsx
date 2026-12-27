"use client";
import { useEffect, useState } from "react";
import {
  Boxes,
  Play,
  Plus,
  History,
  RefreshCw,
  ArrowRight,
  Workflow as FlowIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  workflowSchema,
  workflowEvents,
  hasText,
  hasLead,
  hasLabel,
  type Catalog,
  type Workflow,
  type Trigger,
} from "@/lib/label-workflows";

const endpoint = "/api/labels/workflows";
const line = "flex flex-wrap items-center gap-2";
const panel = "min-w-0 rounded-2xl border bg-background p-4 sm:p-5 space-y-4";
const grid = "grid min-w-0 gap-3 sm:grid-cols-2";
const field = "grid min-w-0 gap-1.5 text-sm font-medium";
const input =
  "w-full min-w-0 rounded-xl border bg-background px-3 py-2 text-sm font-normal";
const hint = "text-sm text-muted-foreground";
const blank: Workflow = { name: "", event: "message", terms: [] };
const models: [Trigger, string, string, number][] = [
  ["instagram", "Interesse pelo Instagram", "quero, interesse", 2],
  ["form", "Retomar novo lead", "", 4],
  ["accepted", "Acompanhar proposta aceita", "", 8],
  ["overdue", "Revisar cobrança vencida", "", 24],
  ["certificate", "Acompanhar conclusão do curso", "", 48],
];
type Rule = Catalog["rules"][number];
async function request(body?: unknown) {
  const res = await fetch(
    endpoint,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  const result = await res.json();
  if (!res.ok)
    throw Error(
      result.error?.message || "Não foi possível atualizar os fluxos.",
    );
  return result;
}
function describe(d: Catalog, c: Workflow) {
  const label = (id: string) =>
    d.labels.find((l) => l.id === id)?.name ?? "indisponível";
  return [
    c.add && "Aplicar " + label(c.add),
    c.remove && "Remover " + label(c.remove),
    c.assign &&
      "Atribuir a " +
        (d.members.find((m) => m.id === c.assign)?.name ?? "indisponível"),
    c.task && "Criar tarefa em " + c.task.hours + " h",
    c.move &&
      "Mover para " +
        (d.stages.find((st) => st.id === c.move)?.name ?? "indisponível"),
  ]
    .filter(Boolean)
    .join(" · ");
}
export function LabelWorkflows() {
  const [data, setData] = useState<Catalog>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<Rule>();
  const [draft, setDraft] = useState<Workflow>();
  const [terms, setTerms] = useState("");
  const [sample, setSample] = useState("");
  const [labels, setLabels] = useState<string[]>([]);
  const [stage, setStage] = useState("");
  const [test, setTest] = useState("");
  const [confirm, setConfirm] = useState("");
  useEffect(() => {
    let alive = true;
    request()
      .then((value) => {
        if (alive) setData(value);
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    return () => {
      alive = false;
    };
  }, []);
  async function run(body?: unknown, message = "") {
    setBusy(true);
    setNotice("");
    setError("");
    setConfirm("");
    try {
      if (body) await request(body);
      setDraft(undefined);
      setNotice(message);
      setData(await request());
      if (body) window.dispatchEvent(new Event("crm-labels"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha de comunicação.");
    } finally {
      setBusy(false);
    }
  }
  if (!data)
    return (
      <div role="status" className={panel}>
        {error || "Carregando fluxos…"}
        {error && (
          <Button variant="outline" onClick={() => run()}>
            Atualizar
          </Button>
        )}
      </div>
    );
  const d = data;
  function open(c: Workflow, r?: Rule) {
    setDraft(c);
    setEditing(r);
    setTerms(c.terms.join(", "));
    setStage(c.sourceStage ?? "");
    setLabels(
      [c.require, c.event === "added" ? c.sourceLabel : undefined].filter(
        (x): x is string => !!x,
      ),
    );
    setSample(c.terms[0] ?? "");
    setTest("");
    setError("");
    setNotice("");
    setConfirm("");
  }
  const msg = (
    <div
      role="status"
      className={error ? "text-sm text-destructive" : "text-sm text-brand-text"}
    >
      {error || notice}
    </div>
  );
  if (!draft)
    return (
      <section className="space-y-4">
        <div className={panel}>
          <div className={line}>
            <FlowIcon size={19} className="text-brand-text" />
            <h2 className="font-semibold">
              Fluxos de etiquetas · {d.rules.length}
            </h2>
            <Button
              className="ml-auto"
              disabled={busy}
              onClick={() => open(blank)}
            >
              <Plus size={16} />
              Novo fluxo
            </Button>
          </div>
          <p className={hint}>
            Combine condições e ações para novos eventos de contatos
            identificados. Cada evento correspondente executa o fluxo uma vez,
            sem enviar mensagens.
          </p>
          {msg}
          {d.rules.map((r) => (
            <article key={r.id} className={line + " border-t pt-4"}>
              <div className="mr-auto min-w-0 break-words">
                <strong>{r.config.name}</strong>{" "}
                <span className="rounded-full bg-brand-tint px-2 py-1 text-xs text-brand-text">
                  {r.active ? "Ativo" : "Pausado"}
                </span>
                <p className={hint + " mt-1"}>
                  {workflowEvents[r.config.event]}{" "}
                  <ArrowRight className="inline" size={13} />{" "}
                  {describe(d, r.config)}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => open(r.config, r)}
              >
                Editar
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  run(
                    {
                      op: "toggle",
                      id: r.id,
                      version: r.version,
                      active: !r.active,
                    },
                    r.active ? "Fluxo pausado." : "Fluxo ativado.",
                  )
                }
              >
                {r.active ? "Pausar" : "Ativar"}
              </Button>
              {confirm === r.id ? (
                <>
                  <Button
                    variant="destructive"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      run(
                        { op: "delete", id: r.id, version: r.version },
                        "Fluxo excluído. O histórico foi preservado.",
                      )
                    }
                  >
                    Confirmar exclusão
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setConfirm("")}
                  >
                    Cancelar
                  </Button>
                </>
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => setConfirm(r.id)}
                >
                  Excluir
                </Button>
              )}
            </article>
          ))}
          <h3 className={line + " border-t pt-4 font-semibold"}>
            <Boxes size={17} /> Começar com um modelo
          </h3>
          <div className={line}>
            {models.map(([event, name, keywords, hours]) => (
              <Button
                key={event}
                disabled={busy}
                variant="outline"
                size="sm"
                onClick={() =>
                  open({
                    name,
                    event,
                    terms: keywords ? keywords.split(", ") : [],
                    task: { title: name, hours, member: d.owner, priority: 1 },
                  })
                }
              >
                {name}
              </Button>
            ))}
          </div>
        </div>
        <div className={panel}>
          <div className={line}>
            <History size={18} />
            <h2 className="font-semibold">Últimas execuções</h2>
            <Button
              disabled={busy}
              size="sm"
              className="ml-auto"
              variant="outline"
              onClick={() => run()}
            >
              <RefreshCw size={14} />
              Atualizar
            </Button>
          </div>
          {!d.history.length && (
            <p className={hint}>As últimas 50 execuções aparecerão aqui.</p>
          )}
          <div className="max-h-96 divide-y overflow-auto">
            {d.history.map((h) => (
              <div key={h.id} className={line + " py-3 text-sm"}>
                <div className="mr-auto">
                  <strong>{h.name}</strong> ·{" "}
                  {h.contact ?? "Contato indisponível"}
                  <p className={hint}>
                    {new Date(h.created_at).toLocaleString("pt-BR")} ·{" "}
                    {workflowEvents[h.event]}
                  </p>
                </div>
                <span>
                  {
                    (
                      {
                        pending: "Na fila",
                        error: "Falha",
                        done: "Concluído",
                        skipped: "Ignorado",
                      } as Record<string, string>
                    )[h.state]
                  }{" "}
                  {h.summary && "· " + h.summary}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  const c = draft;
  const task = c.task;
  function patch(change: Partial<Workflow>) {
    setDraft({ ...c, ...change });
    setTest("");
    setError("");
  }
  function select(
    title: string,
    items: Catalog["labels"],
    value: string | undefined,
    update: (value: string | undefined) => void,
    placeholder = "Nenhuma",
  ) {
    return (
      <label className={field}>
        {title}
        <select
          className={input}
          value={value ?? ""}
          onChange={(e) => update(e.target.value || undefined)}
        >
          <option value="">{placeholder}</option>
          {items.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </label>
    );
  }
  async function submit(simulate: boolean) {
    const parsed = workflowSchema.safeParse({
      ...c,
      terms: terms
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
    });
    setError("");
    setTest("");
    if (!c.name.trim()) return setError("Informe o nome do fluxo.");
    if (!parsed.success)
      return setError(
        parsed.error.issues.find((i) => i.code === "custom")?.message ??
          "Confira as opções obrigatórias, os termos e o prazo da tarefa.",
      );
    if (!simulate)
      return run(
        {
          op: "save",
          config: parsed.data,
          current: editing
            ? { id: editing.id, version: editing.version }
            : undefined,
        },
        "Fluxo salvo.",
      );
    setBusy(true);
    try {
      const result = await request({
        op: "simulate",
        config: parsed.data,
        text: sample,
        labels,
        stage,
      });
      setTest(
        result.matches
          ? "Condições atendidas. Ações previstas • " + describe(d, c)
          : "O exemplo não atende às condições.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao simular.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <fieldset disabled={busy} className="min-w-0 space-y-4">
      <div className={line}>
        <FlowIcon size={20} />
        <h2 className="font-semibold">
          {editing ? "Editar fluxo" : "Novo fluxo"}
        </h2>
        <Button
          className="ml-auto"
          variant="outline"
          size="sm"
          onClick={() => setDraft(undefined)}
        >
          Cancelar
        </Button>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className={panel}>
          <h3 className="font-semibold">1 · Quando executar</h3>
          <label className={field}>
            Nome do fluxo
            <input
              className={input}
              value={c.name}
              maxLength={80}
              onChange={(e) => patch({ name: e.target.value })}
            />
          </label>
          <label className={field}>
            Evento
            <select
              className={input}
              value={c.event}
              onChange={(e) => {
                const event = e.target.value as Trigger;
                patch({
                  event,
                  sourceLabel: undefined,
                  sourceStage: undefined,
                  move: undefined,
                  assign: undefined,
                });
                setStage("");
                setTerms("");
                setSample("");
                setLabels([]);
              }}
            >
              {Object.entries(workflowEvents)
                .filter(([event]) => event !== "conversion" || d.marketing)
                .map(([event, name]) => (
                  <option key={event} value={event}>
                    {name}
                  </option>
                ))}
            </select>
          </label>
          {hasLabel(c.event) &&
            select(
              "Etiqueta de origem",
              d.labels,
              c.sourceLabel,
              (sourceLabel) => patch({ sourceLabel }),
              "Escolher etiqueta",
            )}
          {hasLead(c.event) &&
            select(
              "Etapa de origem",
              d.stages,
              c.sourceStage,
              (sourceStage) => {
                patch({ sourceStage });
                setStage(sourceStage ?? "");
              },
              "Qualquer etapa",
            )}
          {hasText(c.event) && (
            <label className={field}>
              Contém algum dos termos (opcional)
              <input
                className={input}
                value={terms}
                onChange={(e) => {
                  setTerms(e.target.value);
                  setTest("");
                }}
                placeholder="quero, curso"
              />
              <span className={hint}>Separe até 20 trechos por vírgula.</span>
            </label>
          )}
          <div className={grid}>
            {select(
              "Já tem a etiqueta",
              d.labels,
              c.require,
              (x) => patch({ require: x }),
              "Sem restrição",
            )}
            {select(
              "Não tem a etiqueta",
              d.labels,
              c.exclude,
              (exclude) => patch({ exclude }),
              "Sem restrição",
            )}
          </div>
          <p className={hint}>
            As condições são verificadas no momento do evento. Ações deste fluxo
            não iniciam outros fluxos de etiquetas.{" "}
            {hasLabel(c.event) &&
              "O gatilho considera ações manuais, da IA e de etiquetas dinâmicas."}
          </p>
        </section>
        <section className={panel}>
          <h3 className="font-semibold">2 · Ações combinadas</h3>
          <p className={hint}>
            Etiquetas protegidas ou dinâmicas ficam fora das ações.
          </p>
          <div className={grid}>
            {select(
              "Aplicar etiqueta",
              d.labels.filter((l) => l.writable),
              c.add,
              (add) => patch({ add }),
            )}
            {select(
              "Remover etiqueta",
              d.labels.filter((l) => l.writable),
              c.remove,
              (remove) => patch({ remove }),
            )}
          </div>
          {c.event === "message" &&
            select(
              "Atribuir conversas sem responsável",
              d.members,
              c.assign,
              (assign) => patch({ assign }),
              "Não atribuir",
            )}
          {hasLead(c.event) &&
            select(
              "Mover negociação aberta no mesmo funil",
              d.stages.filter(
                (s) => s.kind === "open" && s.id !== c.sourceStage,
              ),
              c.move,
              (move) => patch({ move }),
              "Manter etapa",
            )}
          <label className={line + " border-t pt-4 text-sm font-semibold"}>
            <input
              type="checkbox"
              checked={!!task}
              onChange={(e) =>
                patch({
                  task: e.target.checked
                    ? { title: c.name, hours: 24, member: d.owner, priority: 1 }
                    : undefined,
                })
              }
            />
            Criar tarefa vinculada ao contato
          </label>
          {task && (
            <>
              <label className={field}>
                Título da tarefa
                <input
                  className={input}
                  maxLength={160}
                  value={task.title}
                  onChange={(e) =>
                    patch({ task: { ...task, title: e.target.value } })
                  }
                />
              </label>
              {select(
                "Responsável",
                d.members,
                task.member,
                (x) => patch({ task: { ...task, member: x ?? "" } }),
                "Escolher responsável",
              )}
              <div className={grid}>
                <label className={field}>
                  Prazo em horas
                  <input
                    type="number"
                    className={input}
                    min={1}
                    max={720}
                    value={task.hours || ""}
                    onChange={(e) =>
                      patch({
                        task: { ...task, hours: Number(e.target.value) },
                      })
                    }
                  />
                </label>
                <label className={field}>
                  Prioridade
                  <select
                    className={input}
                    value={task.priority}
                    onChange={(e) =>
                      patch({
                        task: { ...task, priority: Number(e.target.value) },
                      })
                    }
                  >
                    {["Sem prioridade", "Baixa", "Média", "Alta"].map(
                      (p, i) => (
                        <option key={p} value={i}>
                          {p}
                        </option>
                      ),
                    )}
                  </select>
                </label>
              </div>
              <p className={hint}>
                Uma nova tarefa por evento, mesmo se a etiqueta já estiver
                aplicada.
              </p>
            </>
          )}
        </section>
      </div>
      <section className={panel}>
        <h3 className="font-semibold">3 · Testar sem executar ações</h3>
        <div className={grid}>
          {hasText(c.event) && (
            <label className={field}>
              Texto de exemplo
              <input
                className={input}
                value={sample}
                maxLength={2000}
                onChange={(e) => {
                  setSample(e.target.value);
                  setTest("");
                }}
              />
            </label>
          )}
          {hasLead(c.event) &&
            select(
              "Etapa de exemplo",
              d.stages,
              stage,
              (x) => {
                setStage(x ?? "");
                setTest("");
              },
              "Sem etapa",
            )}
        </div>
        {(c.require || c.exclude) && (
          <div className={line}>
            <span className={hint}>Etiquetas no exemplo</span>
            {d.labels
              .filter((l) => [c.require, c.exclude].includes(l.id))
              .map((l) => (
                <label className={line + " text-sm"} key={l.id}>
                  <input
                    type="checkbox"
                    checked={labels.includes(l.id)}
                    onChange={(e) => {
                      setLabels(
                        e.target.checked
                          ? [...labels, l.id]
                          : labels.filter((id) => id !== l.id),
                      );
                      setTest("");
                    }}
                  />
                  {l.name}
                </label>
              ))}
          </div>
        )}
        <p className={hint}>
          A simulação verifica as condições do evento. O CRM confere as
          permissões e os dados reais ao executar.
        </p>
        {test && (
          <p
            role="status"
            className="rounded-xl bg-brand-tint p-3 text-sm text-brand-text"
          >
            {test}
          </p>
        )}
        {msg}
        <div className={line}>
          <Button variant="outline" onClick={() => submit(true)}>
            <Play size={15} />
            Simular
          </Button>
          <Button className="ml-auto" onClick={() => submit(false)}>
            {editing ? "Salvar alterações" : "Ativar fluxo"}
          </Button>
        </div>
      </section>
    </fieldset>
  );
}
