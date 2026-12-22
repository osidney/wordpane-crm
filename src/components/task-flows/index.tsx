"use client";
import { askCrm } from "@/components/ui/ask-crm";
import { useEffect, useState } from "react";
import { Workflow, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import {
  flowPanel,
  editFlow,
  findFlowClient,
} from "@/server/task-flows/actions";
import { presets, triggers, type Trigger } from "./kinds";

type Data = NonNullable<Awaited<ReturnType<typeof flowPanel>>>;
type Model = Data["models"][number];
type Props = { onCreated?: () => void };
const input =
  "w-full min-w-0 rounded-lg border bg-background px-3 py-2 font-normal";
const actions = "flex flex-wrap gap-2 justify-end items-center";
const box = "grid gap-3 rounded-xl border p-3 min-w-0 [overflow-wrap:anywhere]";
export function TaskFlows({ onCreated }: Props) {
  const [open, set] = useState(false);
  return (
    <>
      <Button
        data-compact-action
        aria-label="Modelos e automações"
        title="Modelos e automações"
        variant="outline"
        type="button"
        size="sm"
        onClick={() => set(true)}
      >
        <Workflow size={15} />
        <span>Modelos e automações</span>
      </Button>
      {open && <Panel close={() => set(false)} onCreated={onCreated} />}
    </>
  );
}
function Panel({ close, onCreated }: Props & { close: () => void }) {
  const [data, set] = useState<Data | null>(null),
    [tab, select] = useState("list"),
    [notice, report] = useState(""),
    [busy, wait] = useState(false);
  const [draft, edit] = useState<Model | null>(null),
    [trigger, pick] = useState<Trigger>("manual"),
    [key, request] = useState("");
  const [contacts, show] = useState<Data["plans"]>([]),
    [contact, choose] = useState("");
  useEffect(() => {
    void load();
  }, []);
  async function load() {
    try {
      const d = await flowPanel();
      set(d);
      if (!d) report("O acesso de edição às tarefas é necessário.");
    } catch {
      report("Não foi possível carregar seus modelos.");
    }
  }
  async function send(op: Parameters<typeof editFlow>[2]) {
    if (!data || busy) return;
    wait(true);
    report("");
    try {
      if (!(await editFlow(data.org, data.member, op))) {
        report("Confira os campos e suas permissões.");
        return;
      }
      if (op.kind === "run") onCreated?.();
      await load();
      if (op.kind !== "share") select("list");
      report(
        {
          run: "Tarefa criada na sua lista.",
          save: "Modelo salvo. Para automatizar, ative a regra.",
          enable:
            op.kind === "enable" && op.value
              ? "Regra ativa para novos eventos."
              : "Regra pausada.",
          remove: "Modelo removido.",
          share: "Visibilidade atualizada.",
        }[op.kind],
      );
    } catch {
      report("Falha ao salvar. Confira a lista antes de repetir.");
    } finally {
      wait(false);
    }
  }
  function go(t: string, m: Model | null = null) {
    select(t);
    edit(m);
    pick(m?.trigger_kind ?? "manual");
    report("");
    choose("");
    show([]);
    request(crypto.randomUUID());
  }
  return (
    <CrmDialog
      title="Modelos e automações"
      description="Planeje etapas e acompanhe entregas."
      icon={Workflow}
      busy={busy}
      onClose={close}
      stable
      footer={
        <div className="grid gap-2 w-full">
          {notice && (
            <p role="status" className="text-xs">
              {notice}
            </p>
          )}
          <div className={actions}>
            {tab !== "list" && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => go("list")}
              >
                Voltar
              </Button>
            )}
            <Button variant="outline" disabled={busy} onClick={close}>
              Fechar
            </Button>
          </div>
        </div>
      }
    >
      <fieldset disabled={busy} className="grid min-w-0 gap-3 p-4 text-sm">
        {!data ? (
          <p>Carregando modelos…</p>
        ) : tab === "list" ? (
          <>
            <div className={actions}>
              {data.owner && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => go("portal")}
                >
                  Área do cliente
                </Button>
              )}
              <Button size="sm" onClick={() => go("edit")}>
                <Plus size={14} />
                Novo modelo
              </Button>
            </div>
            {!data.models.length && (
              <p>Salve um modelo para reutilizar suas tarefas e subtarefas.</p>
            )}
            {data.models.map((m) => (
              <article key={m.id} className={box}>
                <strong>{m.title}</strong>
                <p>
                  {m.steps.length} etapas · {m.due_days} dia(s) · {m.count}{" "}
                  execução(ões)
                </p>
                <p className="text-xs text-text-2">
                  {triggers[m.trigger_kind]}
                  {m.stage_id &&
                    " · " +
                      (data.stages.find((x) => x.id === m.stage_id)?.name ??
                        "Etapa indisponível")}
                  {m.plan_id &&
                    " · " +
                      (data.plans.find((x) => x.id === m.plan_id)?.name ??
                        "Plano indisponível")}
                  {m.trigger_kind !== "manual" &&
                    (m.active ? " · Ativa" : " · Pausada")}
                </p>
                <div className={actions}>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      if (
                        (await askCrm({title:"Remover modelo?", message:"Remover o modelo e suspender a exibição no portal? As tarefas criadas serão mantidas.", confirmLabel:"Remover modelo", tone:"danger"}))
                      )
                        void send({ kind: "remove", id: m.id });
                    }}
                  >
                    Excluir
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => go("edit", m)}
                  >
                    Editar
                  </Button>
                  {data.owner && m.trigger_kind !== "manual" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        if (
                          m.active ||
                          (await askCrm({title:"Ativar automação?", message:"Criar uma tarefa por novo evento de " +
                              triggers[m.trigger_kind] +
                              "? A regra depende do módulo ativo. Confira possíveis duplicidades com outras automações.", confirmLabel:"Ativar automação", tone:"success"}))
                        )
                          void send({
                            kind: "enable",
                            id: m.id,
                            value: !m.active,
                          });
                      }}
                    >
                      {m.active ? "Pausar" : "Ativar"}
                    </Button>
                  )}
                  <Button size="sm" onClick={() => go("run", m)}>
                    Usar
                  </Button>
                </div>
              </article>
            ))}
            <strong>Começar com um exemplo</strong>
            <div className="grid gap-2 sm:grid-cols-2">
              {presets.map((p) => (
                <button
                  className={box + " text-left hover:bg-subtle"}
                  key={p.title}
                  onClick={() =>
                    go("edit", {
                      id: "",
                      title: p.title,
                      steps: p.steps,
                      due_days: p.due,
                      trigger_kind: "manual",
                      stage_id: null,
                      plan_id: null,
                      active: false,
                      count: 0,
                    })
                  }
                >
                  {p.title}
                  <small>{p.steps.length} etapas</small>
                </button>
              ))}
            </div>
          </>
        ) : tab === "portal" ? (
          <>
            <p>
              O portal mostra somente o nome público, a situação e a contagem de
              etapas. O conteúdo das tarefas continua interno.
            </p>
            {!data.runs.length && (
              <p>
                Use um modelo com um contato vinculado para liberar o progresso.
              </p>
            )}
            {data.runs.map((r) => (
              <form
                key={r.id}
                className={box}
                onSubmit={async (e) => {
                  e.preventDefault();
                  const label = String(new FormData(e.currentTarget).get("label"));
                  if ((await askCrm({title:"Compartilhar progresso?", message:"Compartilhar o progresso com " + r.name + "?", confirmLabel:"Compartilhar", tone:"success"})))
                    void send({
                      kind: "share",
                      id: r.id,
                      label,
                    });
                }}
              >
                <strong>
                  {r.name} · {r.title}
                </strong>
                <label>
                  Nome público
                  <input
                    className={input}
                    name="label"
                    required
                    maxLength={180}
                    defaultValue={r.client_label ?? ""}
                  />
                </label>
                <div className={actions}>
                  {r.client_label && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        send({ kind: "share", id: r.id, label: null })
                      }
                    >
                      Ocultar
                    </Button>
                  )}
                  <Button type="submit" size="sm">
                    {r.client_label ? "Atualizar" : "Compartilhar"}
                  </Button>
                </div>
              </form>
            ))}
          </>
        ) : tab === "run" && draft ? (
          <>
            <strong>{draft.title}</strong>
            <ol className="list-decimal pl-5">
              {draft.steps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
            {data.owner && (
              <form
                className="grid gap-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  wait(true);
                  choose("");
                  try {
                    const options = await findFlowClient(
                      String(new FormData(e.currentTarget).get("q")),
                    );
                    show(options);
                    report(options.length ? "" : "Nenhum contato encontrado.");
                  } catch {
                    report("Falha ao consultar contatos.");
                  } finally {
                    wait(false);
                  }
                }}
              >
                <label>
                  Vincular a um contato (opcional)
                  <input
                    name="q"
                    required
                    className={input}
                    minLength={2}
                    placeholder="Buscar por nome"
                  />
                </label>
                <Button variant="outline" size="sm" type="submit">
                  Buscar
                </Button>
                {contacts.length > 0 && (
                  <select
                    aria-label="Contato"
                    className={input}
                    value={contact}
                    onChange={(e) => choose(e.target.value)}
                  >
                    <option value="">Sem vínculo</option>
                    {contacts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
              </form>
            )}
            <Button
              onClick={() =>
                send({
                  kind: "run",
                  id: draft.id,
                  key,
                  contact: contact || null,
                })
              }
            >
              Criar tarefas para mim
            </Button>
          </>
        ) : (
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const steps = String(f.get("steps"))
                .split("\n")
                .map((x) => x.trim())
                .filter(Boolean);
              if (steps.length > 40 || steps.some((x) => x.length > 180)) {
                report("Use até 40 etapas com 180 caracteres por linha.");
                return;
              }
              void send({
                kind: "save",
                title: String(f.get("title")),
                id: draft?.id || undefined,
                steps,
                due_days: Number(f.get("days")),
                trigger_kind: trigger,
                stage_id: String(f.get("stage") || "") || null,
                plan_id: String(f.get("plan") || "") || null,
              });
            }}
          >
            <label>
              Tarefa principal
              <input
                className={input}
                name="title"
                required
                maxLength={180}
                defaultValue={draft?.title}
              />
            </label>
            <label>
              Subtarefas em ordem, uma por linha
              <textarea
                className={input}
                name="steps"
                rows={5}
                defaultValue={draft?.steps.join("\n")}
              />
            </label>
            <label>
              Prazo total em dias
              <input
                name="days"
                type="number"
                min="1"
                max="365"
                required
                className={input}
                defaultValue={draft?.due_days ?? 7}
              />
            </label>
            <small>
              Os prazos das etapas são distribuídos ao longo do período.
            </small>
            {data.owner && (
              <label>
                Criar tarefas para mim
                <select
                  className={input}
                  value={trigger}
                  onChange={(e) => pick(e.target.value as Trigger)}
                >
                  {Object.entries(triggers).map(([k, t]) => (
                    <option key={k} value={k}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {trigger === "lead" && (
              <label>
                Etapa
                <select
                  name="stage"
                  required
                  className={input}
                  defaultValue={draft?.stage_id ?? ""}
                >
                  <option value="">Escolha uma etapa</option>
                  {data.stages.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {["contract", "service", "renewal"].includes(trigger) && (
              <label>
                Plano
                <select
                  name="plan"
                  className={input}
                  defaultValue={draft?.plan_id ?? ""}
                >
                  <option value="">Todos os planos</option>
                  {data.plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {trigger !== "manual" && (
              <small>
                Ao salvar, a regra fica pausada até você ativá-la. Cada novo
                evento cria uma tarefa com suas etapas.
              </small>
            )}
            <Button type="submit">Salvar modelo</Button>
          </form>
        )}
      </fieldset>
    </CrmDialog>
  );
}
