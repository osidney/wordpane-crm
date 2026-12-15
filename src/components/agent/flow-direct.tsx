"use client";

import {
  directActions,
  detailLimit,
  needsDetail,
  type Direct,
} from "@/lib/agent-direct";
import { automatic, tools, type Agent, type Option } from "@/lib/agent-team";
import { field, Field, muted, Select } from "./team-ui";

export function directLabel(action: Direct["action"]) {
  return action === "none" ? "Resposta fixa" : tools[action];
}

export function FlowDirect({
  profile,
  allowed,
  stages,
  value,
  change,
}: {
  profile: Agent;
  allowed?: readonly string[];
  stages: Option[];
  value?: Direct;
  change: (next?: Direct) => void;
}) {
  const options = directActions
    .filter(
      (k) =>
        k === "none" ||
        (profile.permissions.includes(k) && (!allowed || allowed.includes(k))),
    )
    .map((id) => ({ id, name: directLabel(id) }));
  const key = value?.action;
  const confirmation = key === "billing" || key === "booking";
  return (
    <section className="grid min-w-0 gap-2 rounded-xl border bg-card p-3">
      <Select
        label="Ação do destino"
        blank="Deixar a IA decidir"
        options={options}
        value={key ?? ""}
        set={(action) =>
          change(
            action
              ? {
                  action: action as Direct["action"],
                  detail: "",
                  reply: value?.reply ?? "",
                }
              : undefined,
          )
        }
      />
      {value ? (
        <>
          {key === "stage" ? (
            <Select
              label="Etapa de destino"
              options={stages}
              blank="Selecione uma etapa aberta"
              value={value.detail}
              set={(detail) => change({ ...value, detail })}
            />
          ) : needsDetail(value.action) ? (
            <Field
              label={
                key === "qualify"
                  ? "Interesse do contato"
                  : key === "offer" || key === "discount"
                    ? "Nome exato do produto no catálogo"
                    : key === "task"
                      ? "Título da tarefa"
                      : "Título do follow-up"
              }
            >
              <input
                className={field}
                maxLength={detailLimit(value.action)}
                value={value.detail}
                onChange={(e) => change({ ...value, detail: e.target.value })}
              />
            </Field>
          ) : null}
          <Field
            label={
              confirmation || key === "stage"
                ? "Resposta sugerida para revisão"
                : "Resposta ao cliente"
            }
          >
            <textarea
              rows={3}
              className={field}
              value={value.reply}
              placeholder="Ex. Obrigado pelo contato! Vamos verificar."
              maxLength={profile.policy?.length ?? 2000}
              onChange={(e) => change({ ...value, reply: e.target.value })}
            />
          </Field>
          <p className={muted}>
            Cada mensagem que chega ao bloco usa esta configuração, sem consultar o modelo.
            {" "}
            {key === "none"
              ? "O envio segue o modo do canal."
              : !automatic(profile, value)
                ? "O perfil exige revisão da equipe para esta ação."
                : "O canal automático pode executar esta ação. No copiloto, a equipe revisa."}
            {confirmation && " A execução exige confirmação do cliente com o código gerado pelo CRM."}
            {key === "stage" && " A mudança automática de etapa não envia a resposta."}
          </p>
        </>
      ) : (
        <p className={muted}>
          Selecione uma resposta fixa ou uma ferramenta autorizada para definir a ação sem consultar o modelo.
        </p>
      )}
    </section>
  );
}
