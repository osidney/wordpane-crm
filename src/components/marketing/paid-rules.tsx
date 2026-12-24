"use client";
import { useState, useEffect } from "react";
import {
  Workflow,
  Plus,
  RefreshCw,
  History,
  ArrowRight,
  Pause,
  Play,
  ShieldCheck,
} from "lucide-react";
import {
  paidRuleCommand,
  paidRuleData,
} from "@/server/marketing/paid-rule-actions";
import type { PaidRule } from "@/lib/paid-rules";
import { providerNames } from "@/lib/marketing";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Head } from "./charts";
import s from "./marketing.module.css";

type Data = NonNullable<Awaited<ReturnType<typeof paidRuleData>>>;
const labels = { campaign: "Campanha", group: "Conjunto", ad: "Anúncio" };
const states: Record<string, string> = {
  pending: "Na fila",
  done: "Executada",
  skipped: "Ignorada",
  error: "Erro",
};
const accountKey = (m: Data["media"][number]) =>
  JSON.stringify([m.provider, m.account]);
function unique(
  list: Data["media"],
  key: (m: Data["media"][number]) => string,
) {
  return Array.from(new Map(list.map((m) => [key(m), m])).values());
}
function summary(c: Partial<PaidRule>, data: Data) {
  return [
    c.add &&
      "Aplicar " +
        (data.labels.find((l) => l.id === c.add)?.name ||
          "etiqueta indisponível"),
    c.move &&
      "Encaminhar para " +
        (data.stages.find((l) => l.id === c.move)?.name ||
          "etapa indisponível"),
    c.assign &&
      "Atribuir conversa livre a " +
        (data.members.find((l) => l.id === c.assign)?.name ||
          "membro indisponível"),
    c.task &&
      "Criar tarefa para " +
        (data.members.find((l) => l.id === c.task?.member)?.name ||
          "membro indisponível") +
        " em " +
        c.task.hours +
        " h",
    c.task?.product &&
      "Apresentar " +
        (data.products.find((l) => l.id === c.task?.product)?.name ||
          "produto indisponível"),
  ]
    .filter(Boolean)
    .join(" · ");
}
function Editor({
  data,
  close,
  finish,
}: {
  data: Data;
  close: () => void;
  finish: (text: string) => void;
}) {
  const [model, set] = useState<Partial<PaidRule>>({ scope: "campaign" });
  const [busy, lock] = useState(false),
    [notice, tell] = useState(""),
    [valid, approve] = useState(false);
  const update = (patch: Partial<PaidRule>) => {
    set({ ...model, ...patch });
    approve(false);
    tell("");
  };
  const scope = model.scope ?? "campaign";
  const accounts = unique(data.media, accountKey);
  const filtered = data.media.filter(
    (m) => m.provider === model.provider && m.account === model.account,
  );
  const campaigns = unique(filtered, (m) => m.campaign);
  const media = filtered.filter((m) => m.campaign === model.campaign);
  const options =
    scope === "group"
      ? unique(
          media.filter((x) => x.groupId),
          (x) => x.groupId!,
        )
      : unique(
          media.filter((x) => x.ad),
          (x) => x.ad,
        );
  const stage = data.stages.find((st) => st.id === model.move);
  const task = model.task;
  const send = async () => {
    if (busy) return;
    lock(true);
    try {
      const r = await paidRuleCommand({
        op: valid ? "save" : "preview",
        config: {
          ...model,
          scope,
          target: scope === "campaign" ? model.campaign : model.target,
        },
      });
      if (r.error) {
        tell(r.error);
        approve(false);
      } else if (valid) finish(r.message!);
      else {
        approve(true);
        tell(r.message!);
      }
    } catch {
      tell(
        "Não foi possível confirmar a regra. Atualize a lista antes de repetir.",
      );
    } finally {
      lock(false);
    }
  };
  return (
    <CrmDialog
      title="Nova automação de anúncios"
      icon={Workflow}
      busy={busy}
      onClose={close}
      wide
      footer={
        <>
          <Button variant="outline" disabled={busy} onClick={close}>
            Cancelar
          </Button>
          <Button onClick={send} disabled={busy}>
            {valid ? <Play size={16} /> : <ShieldCheck size={16} />}
            {valid ? "Ativar regra" : "Validar configuração"}
          </Button>
        </>
      }
    >
      <fieldset disabled={busy} className={s.form}>
        <label className="grid min-w-0 gap-1.5 text-sm font-medium">
          Nome da regra
          <input
            placeholder="Ex. Retorno da campanha de verão"
            maxLength={90}
            value={model.name ?? ""}
            onChange={(e) => update({ name: e.target.value })}
          />
        </label>
        <h3>1. Quando chegar um novo lead</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid min-w-0 gap-1.5 text-sm font-medium">
            Conta de anúncios
            <select
              value={
                model.account
                  ? JSON.stringify([model.provider, model.account])
                  : ""
              }
              onChange={(e) => {
                const item = accounts.find(
                  (x) => accountKey(x) === e.target.value,
                );
                update({
                  provider: item?.provider,
                  account: item?.account,
                  campaign: undefined,
                  target: undefined,
                });
              }}
            >
              <option value="">Selecionar conta</option>
              {accounts.map((m) => (
                <option key={accountKey(m)} value={accountKey(m)}>
                  {providerNames[m.provider]} · {m.accountName} · {m.account}
                </option>
              ))}
            </select>
          </label>
          <label className="grid min-w-0 gap-1.5 text-sm font-medium">
            Campanha
            <select
              value={model.campaign ?? ""}
              disabled={!filtered.length}
              onChange={(e) =>
                update({ campaign: e.target.value, target: undefined })
              }
            >
              <option value="">Selecionar campanha</option>
              {campaigns.map((m) => (
                <option key={m.campaign} value={m.campaign}>
                  {m.name} · {m.campaign}
                </option>
              ))}
            </select>
          </label>
          <label className="grid min-w-0 gap-1.5 text-sm font-medium">
            Filtrar por
            <select
              value={scope}
              onChange={(e) =>
                update({
                  scope: e.target.value as PaidRule["scope"],
                  target: undefined,
                })
              }
            >
              <option value="campaign">Campanha inteira</option>
              <option value="group" disabled={!media.some((m) => m.groupId)}>
                Conjunto de anúncios
              </option>
              <option value="ad" disabled={!media.some((m) => m.ad)}>
                Anúncio específico
              </option>
            </select>
          </label>
          {scope !== "campaign" && (
            <label className="grid min-w-0 gap-1.5 text-sm font-medium">
              {labels[scope]}
              <select
                value={model.target ?? ""}
                onChange={(e) => update({ target: e.target.value })}
              >
                <option value="">Selecionar</option>
                {options.map((m) =>
                  scope === "group" ? (
                    <option key={m.groupId} value={m.groupId!}>
                      {m.groupName} · {m.groupId}
                    </option>
                  ) : (
                    <option key={m.ad} value={m.ad}>
                      {m.adName} · {m.ad}
                    </option>
                  ),
                )}
              </select>
            </label>
          )}
        </div>
        <h3>2. Escolha as ações</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid min-w-0 gap-1.5 text-sm font-medium">
            Etiqueta
            <select
              value={model.add ?? ""}
              onChange={(e) => update({ add: e.target.value || undefined })}
            >
              <option value="">Não aplicar</option>
              {data.labels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid min-w-0 gap-1.5 text-sm font-medium">
            Responsável pela conversa
            <select
              value={model.assign ?? ""}
              onChange={(e) => update({ assign: e.target.value || undefined })}
            >
              <option value="">Manter responsável</option>
              {data.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="grid min-w-0 gap-1.5 text-sm font-medium">
          Funil e etapa de destino
          <select
            value={model.move ?? ""}
            onChange={(e) => update({ move: e.target.value || undefined })}
          >
            <option value="">Manter negociação</option>
            {data.stages.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        {stage && (
          <div className={s.note}>
            <strong>Regras da etapa</strong>
            <span>Follow-up · {stage.cadence || "Sem cadência ativa"}</span>
            <span>
              Agentes com regra específica · {stage.agents || "Nenhum"}
            </span>
            <small>
              A cadência depende das condições do Follow-up. Na próxima
              mensagem, o atendimento respeita canal, horário e permissões da
              IA.
            </small>
          </div>
        )}
        <label className="flex items-center gap-2">
          <input
            className="!min-h-0 size-4 !p-0"
            type="checkbox"
            checked={!!task}
            onChange={(e) =>
              update({
                task: e.target.checked
                  ? {
                      member: model.assign || "",
                      hours: 1,
                      title: "Entrar em contato com o novo lead",
                    }
                  : undefined,
              })
            }
          />
          Criar tarefa de retorno na Agenda
        </label>
        {task && (
          <>
            <label className="grid min-w-0 gap-1.5 text-sm font-medium">
              Tarefa
              <input
                value={task.title}
                maxLength={140}
                onChange={(e) =>
                  update({ task: { ...task, title: e.target.value } })
                }
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid min-w-0 gap-1.5 text-sm font-medium">
                Responsável pela tarefa
                <select
                  value={task.member}
                  onChange={(e) =>
                    update({ task: { ...task, member: e.target.value } })
                  }
                >
                  <option value="">Selecionar pessoa</option>
                  {data.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid min-w-0 gap-1.5 text-sm font-medium">
                Prazo em horas
                <input
                  type="number"
                  min={1}
                  max={720}
                  value={task.hours || ""}
                  onChange={(e) =>
                    update({ task: { ...task, hours: Number(e.target.value) } })
                  }
                />
              </label>
            </div>
            <label className="grid min-w-0 gap-1.5 text-sm font-medium">
              Produto sugerido na tarefa
              <select
                value={task.product ?? ""}
                onChange={(e) =>
                  update({
                    task: { ...task, product: e.target.value || undefined },
                  })
                }
              >
                <option value="">Sem produto</option>
                {data.products.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <div className={s.note}>
          <h3>Prévia da regra</h3>
          <span>{summary(model, data) || "Escolha ao menos uma ação."}</span>
          <small>
            Links públicos com UTMs permitem apenas etiquetas e tarefas. A
            transferência exige captação autenticada ou referência de anúncio na
            conversa. A atribuição vale para conversas sem responsável. A regra
            não envia mensagens diretamente. Ao mover a negociação, podem ser
            acionadas as automações da etapa.
          </small>
        </div>
        {notice && <strong role="status">{notice}</strong>}
      </fieldset>
    </CrmDialog>
  );
}
export function PaidRules() {
  const [data, set] = useState<Data | null>(null),
    [busy, lock] = useState(false),
    [notice, tell] = useState(""),
    [editor, show] = useState(false);
  async function reload(input?: unknown, message = "") {
    lock(true);
    try {
      const result = input ? await paidRuleCommand(input) : null;
      const next = await paidRuleData();
      set(next);
      tell(
        next
          ? result?.error || result?.message || message
          : "Somente o proprietário pode acessar as regras.",
      );
    } catch {
      tell("Não foi possível atualizar as regras. Tente novamente.");
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    void reload();
  }, []);
  return (
    <div className={s.stack}>
      <section className={s.card}>
        <Head title="Automações de anúncios" icon={Workflow}>
          <div className={s.row}>
            <Button
              variant="outline"
              aria-label="Atualizar regras"
              disabled={busy}
              onClick={() => void reload()}
            >
              <RefreshCw size={15} />
            </Button>
            <Button
              disabled={busy || !data?.media.length}
              onClick={() => show(true)}
            >
              <Plus size={16} />
              Nova regra
            </Button>
          </div>
        </Head>
        <p>
          Cada lead entra uma vez. A regra do anúncio tem prioridade sobre a do
          conjunto e a da campanha. Apenas novos leads com origem identificada
          são considerados.
        </p>
        {notice && <strong role="status">{notice}</strong>}
        {!data && !notice && <p>Carregando regras…</p>}
        {data && !data.media.length && (
          <div className={s.note}>
            <strong>Sincronize uma conta com campanhas para começar.</strong>
            <p>
              Use os identificadores da campanha e do anúncio nos links de
              captação.
            </p>
          </div>
        )}
        {data && !!data.media.length && !data.rules.length && (
          <div className={s.note}>
            <strong>Crie sua primeira automação</strong>
            <p>
              Escolha uma campanha, defina a etapa e prepare a equipe para o
              primeiro contato.
            </p>
          </div>
        )}
        {data?.rules.map((r) => (
          <div key={r.id} className={s.line + " " + s.between}>
            <div className="min-w-0 flex-1">
              <h3>
                {r.config.name} · {r.active ? "Ativa" : "Pausada"}
              </h3>
              <small>
                {providerNames[r.config.provider]} · {labels[r.config.scope]} ·{" "}
                {r.config.target}
              </small>
              <p>{summary(r.config, data)}</p>
            </div>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() =>
                void reload({
                  op: r.active ? "pause" : "resume",
                  id: r.id,
                  revision: r.revision,
                })
              }
            >
              {r.active ? <Pause size={15} /> : <Play size={15} />}
              {r.active ? "Pausar" : "Reativar"}
            </Button>
          </div>
        ))}
      </section>
      <section className={s.card}>
        <Head title="Execuções recentes" icon={History} />
        {!data?.history.length && (
          <p>Os resultados das regras aparecerão após a chegada dos leads.</p>
        )}
        {data?.history.map((j) => (
          <div className={s.line + " " + s.between} key={j.id}>
            <div>
              <strong>{j.name || "Verificação de origem"}</strong>
              <p>{j.summary || "Aguardando processamento"}</p>
            </div>
            <small>{new Date(j.created).toLocaleString("pt-BR")}</small>
            <span className="inline-flex items-center gap-1">
              <ArrowRight size={14} />
              {states[j.state]}
            </span>
          </div>
        ))}
      </section>
      {editor && data && (
        <Editor
          data={data}
          close={() => show(false)}
          finish={(text) => {
            show(false);
            void reload(undefined, text);
          }}
        />
      )}
    </div>
  );
}
