"use client";

import { Portrait } from "./portrait";
import { useState } from "react";
import {
  Check,
  CheckCircle2,
  CircleAlert,
  ClipboardList,
  Network,
  Users,
} from "lucide-react";
import type { Template } from "@/lib/agent-catalog";
import type { CatalogResources } from "@/lib/catalog-resources";
import { modes, transfers, type Team, type Directory } from "@/lib/agent-team";
import {
  assess,
  connected,
  generalRule,
  installTemplates,
  type Bindings,
} from "@/lib/agent-install";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Button } from "@/components/ui/button";
import { Field, Select, field, grid, muted, entries } from "./team-ui";

export function InstallTemplate({
  selection,
  title,
  team,
  options,
  close,
  apply,
  resources,
}: {
  selection: Template[];
  title: string;
  team: Team;
  options: Directory;
  close: () => void;
  apply: (team: Team) => void;
  resources: CatalogResources;
}) {
  const [values, set] = useState<Bindings>({
    channel: "test",
    funnel: "",
    stage: "",
    member: "",
    company: resources.company,
    mode: "review",
  });
  const [error, fail] = useState("");
  function update(patch: Partial<Bindings>) {
    const scopeChanged =
      "general" in patch ||
      "funnel" in patch ||
      "stage" in patch ||
      "channel" in patch;
    set((old) => ({
      ...old,
      beforeGeneral: scopeChanged ? false : old.beforeGeneral,
      ...patch,
    }));
    fail("");
  }
  const test = values.channel === "test";
  const mode = team.channels[values.channel] ?? "human";
  const checks = assess(selection, resources);
  const stages = options.stages.filter((s) => s.funnel === values.funnel);
  const [review, show] = useState<ReturnType<typeof installTemplates>>();
  function preview() {
    try {
      show(installTemplates(team, selection, options, values));
    } catch (e) {
      fail(
        e instanceof Error ? e.message : "Revise a configuração selecionada.",
      );
    }
  }
  const pack = selection.length > 1;
  const channels = connected(options);
  const previous = generalRule(team, values);
  const canPrioritize = !!previous && (pack || !values.general);
  const priorName = team.agents.find((a) => a.id === previous?.agent)?.name;

  return (
    <CrmDialog
      wide
      stable
      title={title}
      description={
        review
          ? "2 de 2 · Revise o rascunho"
          : "1 de 2 · Personalize para sua empresa"
      }
      icon={pack ? Users : ClipboardList}
      onClose={close}
      footer={
        <>
          <Button
            variant="outline"
            onClick={() => (review ? show(undefined) : close())}
          >
            {review ? "Voltar" : "Cancelar"}
          </Button>
          {review ? (
            <Button onClick={() => apply(review.draft)}>
              <Check size={16} />
              Adicionar ao rascunho
            </Button>
          ) : (
            <Button onClick={preview}>Revisar configuração</Button>
          )}
        </>
      }
    >
      <div key={review ? "review" : "edit"} className="space-y-4">
        {!review ? (
          <>
            <div className={grid}>
              <Field label="Empresa">
                <input
                  className={field}
                  value={values.company}
                  maxLength={160}
                  placeholder="Nome usado no atendimento"
                  onChange={(e) => update({ company: e.target.value })}
                />
              </Field>
              <Select
                label="Conexão de atendimento"
                options={[
                  { id: "test", name: "Somente laboratório" },
                  ...channels,
                ]}
                value={values.channel}
                set={(channel) => update({ channel })}
              />
              <Select
                label="Funil de vendas"
                blank="Todos os funis"
                options={options.funnels}
                value={values.funnel}
                set={(funnel) => update({ funnel, stage: "" })}
              />
              <Field label="Etapa de atendimento">
                <select
                  className={field}
                  disabled={!values.funnel}
                  value={values.stage}
                  onChange={(e) => update({ stage: e.target.value })}
                >
                  <option value="">
                    {values.funnel
                      ? "Todas as etapas"
                      : "Escolha o funil primeiro"}
                  </option>
                  {stages.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Select
                label="Responsável ao pedir atendimento humano"
                blank="Sem responsável fixo"
                options={options.members ?? []}
                value={values.member}
                set={(member) => update({ member })}
              />
              {pack && (
                <Select
                  label="Transferências entre agentes"
                  options={entries(transfers)}
                  value={values.mode}
                  set={(m) => update({ mode: m as Bindings["mode"] })}
                />
              )}
            </div>
            {!pack && (
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={!!values.general}
                  onChange={(e) => update({ general: e.target.checked })}
                />
                Receber também conversas sem palavras-chave dentro do escopo
                escolhido
              </label>
            )}
            {canPrioritize && (
              <label className="flex items-start gap-2 rounded-xl border p-3 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={!!values.beforeGeneral}
                  onChange={(e) => update({ beforeGeneral: e.target.checked })}
                />
                <span>
                  Priorizar as novas palavras-chave antes da regra geral de{" "}
                  {priorName}
                  <span className={"block " + muted}>
                    A regra geral pode receber essas conversas primeiro. Ao
                    marcar, as novas regras entram antes dela na mesma
                    prioridade.
                  </span>
                </span>
              </label>
            )}
            {!channels.length && (
              <p className={muted}>
                Nenhuma conexão disponível. Você pode simular o atendimento no
                Laboratório.
              </p>
            )}
            <section className="rounded-xl border">
              <h3 className="flex items-center gap-2 border-b px-4 py-3 font-semibold">
                <Network className="text-brand-text" size={16} />
                Recursos da empresa
              </h3>
              <ul className="divide-y px-4">
                {checks.map((c) => (
                  <li
                    key={c.label}
                    className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                  >
                    <span className="flex items-center gap-2 font-medium">
                      {c.ready ? (
                        <CheckCircle2 size={15} className="text-brand-text" />
                      ) : (
                        <CircleAlert size={15} className="text-amber-600" />
                      )}
                      {c.label}
                    </span>
                    <span className={muted}>{c.detail}</span>
                  </li>
                ))}
              </ul>
            </section>
            <p className={muted}>
              Os agentes usam o modelo de IA padrão. Revise as pendências antes
              de publicar. A instalação não ativa integrações nem altera o modo
              das conexões.
            </p>
          </>
        ) : (
          <>
            <section className="rounded-xl border p-4">
              <h3 className="mb-1 font-semibold">
                {test
                  ? "Somente laboratório"
                  : channels.find((c) => c.id === values.channel)?.name}{" "}
                ·{" "}
                {options.funnels.find((f) => f.id === values.funnel)?.name ??
                  "Todos os funis"}{" "}
                ·{" "}
                {stages.find((s) => s.id === values.stage)?.name ??
                  "Todas as etapas"}
              </h3>
              <p className={muted}>
                Atendimento humano ·{" "}
                {options.members?.find((m) => m.id === values.member)?.name ??
                  "Sem responsável fixo"}
              </p>
              {pack && (
                <p className={muted}>
                  Transferências entre especialistas · {transfers[values.mode]}
                </p>
              )}
            </section>
            <div className="divide-y rounded-xl border px-4">
              {review.agents.map((a, i) => (
                <div className="flex items-start gap-3 py-3" key={a.id}>
                  <Portrait
                    policy={a.policy}
                    className="size-10 rounded-full"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">
                      {a.name} · {a.role}
                    </p>
                    <p className={muted}>
                      {i === 0 && (pack || values.general)
                        ? "Entrada geral no escopo escolhido"
                        : "Palavras de entrada · " +
                          selection[i]!.keywords.split(",").join(", ")}
                    </p>
                  </div>
                </div>
              ))}
            </div>
            <p className={muted}>
              As regras cobrem o dia inteiro.{" "}
              {canPrioritize && values.beforeGeneral
                ? "As novas palavras-chave entram antes da regra geral de " +
                  priorName +
                  "."
                : "As regras anteriores mantêm a prioridade."}{" "}
              Alterações no CRM exigem revisão. O encaminhamento humano depende
              do acesso à conversa. Teste o rascunho no Laboratório antes de
              publicar.
            </p>
            {[...new Set(review.issues.map((i) => i.message))].map(
              (message) => (
                <p
                  className="rounded-xl border border-amber-500/50 p-3 text-xs"
                  key={message}
                >
                  Revise a ordem em Canais e regras. {message}
                </p>
              ),
            )}
          </>
        )}
        <div
          className={
            "rounded-xl border p-3 text-xs leading-5 " +
            (!test && mode === "auto"
              ? "border-amber-500/60 bg-amber-500/10"
              : "bg-subtle")
          }
          role="status"
        >
          {test ? (
            "Somente laboratório. Estes agentes não atenderão clientes enquanto as regras estiverem no canal de teste."
          ) : (
            <>
              <strong>Modo atual · {modes[mode]}. </strong>
              {mode === "auto"
                ? "Após a publicação, a central ativa poderá responder automaticamente a clientes desta conexão."
                : mode === "human"
                  ? "As novas regras ficarão desativadas. Revise o canal e as regras antes de iniciar o atendimento."
                  : mode === "observe"
                    ? "Apenas observa, sem enviar respostas."
                    : "Respostas aguardam aprovação da equipe."}
            </>
          )}
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </CrmDialog>
  );
}
