"use client";
import { BudgetHistory, price } from "./cadence-history";
import type { quote } from "@/server/prospecting/cadence-budget";
import { useState } from "react";
import { createPortal } from "react-dom";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { api, useData, Field, Notice, when } from "./common";
import {
  channels,
  type CadenceData,
  type Channel,
} from "@/lib/prospect-cadence";
import s from "./prospecting.module.css";

type Info = {
  quote: Awaited<ReturnType<typeof quote>>;
  revision: number;
  channel: Channel;
  destination: string;
  senders: { id: string; name: string }[];
  templates: { id: string; name: string; body: string }[];
};
export function CadenceAction({
  id,
  plan,
  refresh,
}: {
  id: string;
  plan: CadenceData;
  refresh: () => void;
}) {
  const [attempt, reload] = useState(0);
  return (
    <>
      <Action id={id} plan={plan} refresh={() => { reload(v => v + 1); refresh(); }} />
      <BudgetHistory id={id} revision={plan.revision + attempt} />
    </>
  );
}
function Action({
  id,
  plan,
  refresh,
}: {
  id: string;
  plan: CadenceData;
  refresh: () => void;
}) {
  const [open, show] = useState(false);
  const step = plan.steps.find((st) => st.status === "planned");
  if (plan.stop)
    return <Notice error message={"Cadência interrompida · " + plan.stop} />;
  if (!step || plan.checks[step.channel].state === "blocked") return null;
  return (
    <>
      <Button size="sm" type="button" onClick={() => show(true)}>
        Revisar próxima ação
      </Button>
      {open &&
        createPortal(
          <Review
            path={"/api/prospecting/companies/" + id + "/execute"}
            revision={plan.revision}
            step={step}
            close={() => show(false)}
            refresh={refresh}
          />,
          document.body,
        )}
    </>
  );
}

function Review({
  path,
  revision,
  step,
  close,
  refresh,
}: {
  path: string;
  revision: number;
  step: CadenceData["steps"][number];
  close: () => void;
  refresh: () => void;
}) {
  const { data, error } = useData<Info>(path);
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [sender, setSender] = useState(""),
    [template, setTemplate] = useState("");
  const call = step.channel === "call",
    email = step.channel === "email",
    meta = sender === "meta";
  const selected = data?.templates.find((t) => t.id === template);
  const variables = Array.from(
    new Set(selected?.body.match(/\{\{\s*\d+\s*\}\}/g) ?? []),
  ).sort((a, b) => Number(a.replace(/\D/g, "")) - Number(b.replace(/\D/g, "")));
  const stale =
    data && (data.revision !== revision || data.channel !== step.channel);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!data || stale || busy || data.quote.block) return;
    const form = new FormData(e.currentTarget);
    const command = {
      revision,
      destination: data.destination,
      channel: step.channel,
      confirmed: true,
      budgetRevision: data.quote.revision,
    };
    setBusy(true);
    setMessage("");
    try {
      const result = await api<{ phone?: string }>(
        path,
        call
          ? command
          : email
            ? {
                ...command,
                sender,
                body: form.get("body"),
                subject: form.get("subject"),
              }
            : {
                ...command,
                sender,
                body: meta ? "" : form.get("body"),
                template: meta ? template : "",
                variables: meta ? variables.map((k) => form.get(k)) : [],
              },
      );
      if (result.phone && /^\+[1-9]\d{7,14}$/.test(result.phone))
        window.location.href = "tel:" + result.phone;
      close();
      refresh();
    } catch (err) {
      setMessage((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <CrmDialog
      stable
      title={"Revisar · " + channels[step.channel]}
      description={when(step.due)}
      icon={Send}
      busy={busy}
      onClose={close}
      footer={
        <>
          <Button variant="outline" disabled={busy} onClick={close}>
            Cancelar
          </Button>
          <Button
            type="submit"
            form="execute-step"
            disabled={
              busy ||
              !data ||
              !!data.quote.block ||
              !!stale ||
              (!call && !sender)
            }
          >
            {call ? "Abrir discador" : "Confirmar envio"}
          </Button>
        </>
      }
    >
      <Notice
        message={
          error || message || (stale ? "Plano alterado. Atualize a ficha." : "")
        }
        error
      />
      {!data && !error && <p>Verificando permissões…</p>}
      {data && !stale && (
        <form id="execute-step" onSubmit={submit} className={s.stack}>
          <p className="break-words">
            <strong>{data.destination}</strong>
            <br />
            {step.action}
          </p>
          {!call && (
            <Field label="Enviar por">
              <select
                required
                value={sender}
                onChange={(e) => setSender(e.target.value)}
              >
                <option value="">
                  {data.senders.length
                    ? "Selecione a conexão"
                    : "Nenhuma conexão disponível"}
                </option>
                {data.senders.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {email && (
            <Field label="Assunto">
              <input name="subject" required maxLength={250} />
            </Field>
          )}
          {meta ? (
            <>
              <Field label="Modelo de marketing aprovado">
                <select
                  required
                  value={template}
                  onChange={(e) => setTemplate(e.target.value)}
                >
                  <option value="">Selecione o modelo</option>
                  {data.templates.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </Field>
              <p className="whitespace-pre-wrap break-words">
                {selected?.body}
              </p>
              {variables.map((k) => (
                <Field key={template + k} label={"Variável " + k}>
                  <input name={k} maxLength={250} required />
                </Field>
              ))}
            </>
          ) : (
            !call && (
              <Field label="Mensagem">
                <textarea
                  name="body"
                  required
                  rows={4}
                  maxLength={email ? 8000 : 950}
                />
              </Field>
            )
          )}
          <p className={s.meta}>
            {call
              ? "A ligação é manual. Registre o resultado na cadência depois de ligar."
              : "Ao confirmar, a mensagem entra na fila agora e a etapa é concluída. Verifique a entrega em " +
                (email ? "Caixa de e-mail." : "Campanhas.")}
          </p>
          <div className="rounded-xl border p-3 text-sm">
            <strong>
              Estimativa desta ação · {price(data.quote.estimate)}
            </strong>
            <p>
              Plano · {price(data.quote.used)} em custos conhecidos
              {data.quote.missing > 0
                ? " + " + data.quote.missing + " sem preço"
                : ""}{" "}
              ·{" "}
              {data.quote.ceiling === null
                ? "Sem limite definido"
                : "Limite " + price(data.quote.ceiling)}
            </p>
            <Notice error message={data.quote.block} />
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" required key={sender + template} />
            Confirmei o destino, a autorização, o horário e os possíveis custos
            do contato.
          </label>
        </form>
      )}
    </CrmDialog>
  );
}
