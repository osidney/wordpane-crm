"use client";
import { askCrm } from "@/components/ui/ask-crm";
import { CadenceRefusals } from "./cadence-refusals";
import { BudgetHistory } from "./cadence-history";
import { CadenceAction } from "./cadence-action";
import { createPortal } from "react-dom";
import { useState } from "react";
import { CalendarClock, Plus, Trash2 } from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Button } from "@/components/ui/button";
import {
  channels,
  type CadenceData,
  type Channel,
} from "@/lib/prospect-cadence";
import type { TeamDirectory } from "@/lib/work-queue";
import {
  Field,
  Notice,
  api,
  useData,
  when,
  localDate,
  type Company,
} from "./common";
import s from "./prospecting.module.css";
import c from "./cadence.module.css";

const labels = {
  blocked: "Contato bloqueado",
  manual: "Revisão manual",
  registered: "Permissão registrada",
};
export function CadencePanel({
  company,
  team,
  version,
}: {
  company: Company;
  team: TeamDirectory;
  version: number;
}) {
  const path = "/api/prospecting/companies/" + company.id + "/cadence";
  const [revision, refresh] = useState(0);
  const { data, error } = useData<CadenceData>(path, version + revision);
  const [saved, setSaved] = useState<CadenceData>();
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const plan =
    saved && (!data || saved.revision > data.revision) ? saved : data;
  const next = plan?.steps.find((step) => step.status === "planned");
  return (
    <section className={`${s.companyFollowUp} ${c.panel}`}>
      <header>
        <CalendarClock size={18} aria-hidden />
        <h3>Cadência comercial</h3>
      </header>
      <Notice error message={error} />
      {plan && (
        <>
          {next ? (
            <dl>
              <div>
                <dt>Próxima etapa · {channels[next.channel]}</dt>
                <dd className="break-words">{next.action}</dd>
              </div>
              <div>
                <dt>Prazo</dt>
                <dd>{when(next.due)}</dd>
              </div>
              <div>
                <dt>Responsável</dt>
                <dd>
                  {team.members.find((m) => m.id === plan.owner)?.name ||
                    "Reatribua o plano"}
                </dd>
              </div>
              {!plan.stop && (
                <div>
                  <dt>{labels[plan.checks[next.channel].state]}</dt>
                  <dd>{plan.checks[next.channel].reason}</dd>
                </div>
              )}
            </dl>
          ) : (
            <p className={s.meta}>
              {plan.steps.length
                ? "Sem etapas pendentes."
                : "Organize retornos por WhatsApp, e-mail ou ligação sem enviar mensagens."}
            </p>
          )}
          <div className={c.planActions}>
            <CadenceAction
              id={company.id}
              plan={plan}
              refresh={() => {
                refresh((r) => r + 1);
                setNotice(
                  next?.channel === "call"
                    ? "Discador solicitado. Revise o resultado da ligação."
                    : "Ação na fila. Confira a entrega no canal.",
                );
              }}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setNotice("");
                setOpen(true);
              }}
            >
              {plan.steps.length ? "Revisar cadência" : "Planejar cadência"}
            </Button>
          </div>
          <Notice message={notice} />
          <BudgetHistory
            id={company.id}
            revision={version + revision + plan.revision}
          />
          <CadenceRefusals
            key={company.id}
            id={company.id}
            version={version + revision}
            changed={() => {
              setSaved(undefined);
              setNotice("");
              refresh((r) => r + 1);
            }}
          />
          {open &&
            createPortal(
              <Editor
                initial={plan}
                company={company}
                team={team}
                path={path}
                close={() => setOpen(false)}
                save={(value) => {
                  setSaved(value);
                  setOpen(false);
                  setNotice("Plano salvo. Nenhum contato realizado.");
                }}
              />,
              document.body,
            )}
        </>
      )}
    </section>
  );
}
function Editor({
  initial,
  company,
  team,
  path,
  save,
  close,
}: {
  initial: CadenceData;
  company: Company;
  team: TeamDirectory;
  path: string;
  save: (result: CadenceData) => void;
  close: () => void;
}) {
  const [owner, setOwner] = useState(
    initial.owner && !team.members.some((m) => m.id === initial.owner)
      ? ""
      : initial.owner || company.ownerId || team.current,
  );
  const [steps, setSteps] = useState(() =>
    initial.steps.map((step) => ({ ...step, due: localDate(step.due) })),
  );
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [dirty, setDirty] = useState(false);
  async function cancel() {
    if (
      !busy &&
      (!dirty || (await askCrm({title:"Descartar alterações?", message:"Descartar alterações da cadência?", confirmLabel:"Descartar alterações", tone:"warning"})))
    )
      close();
  }
  function append(channel: Channel) {
    const last = steps.at(-1)?.due;
    const due = new Date(Math.max(Date.now(), Date.parse(last ?? "") || 0));
    due.setDate(due.getDate() + 1);
    setSteps([
      ...steps,
      {
        channel,
        due: localDate(due.toISOString()),
        status: "planned",
        action: "",
      },
    ]);
    setDirty(true);
  }
  function edit(i: number, change: Partial<(typeof steps)[number]>) {
    setSteps(steps.map((step, j) => (i === j ? { ...step, ...change } : step)));
    setDirty(true);
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !dirty) return;
    if (!steps.length && !(await askCrm({title:"Remover plano?", message:"Remover o plano desta empresa?", confirmLabel:"Remover plano", tone:"danger"})))
      return;
    setBusy(true);
    setFailure("");
    try {
      const ordered = steps
        .map((step) => ({ ...step, due: new Date(step.due).toISOString() }))
        .sort((a, b) => a.due.localeCompare(b.due));
      if (ordered.some((step, i) => i > 0 && step.due === ordered[i - 1]?.due))
        throw Error("Escolha horários diferentes para as etapas.");
      save(
        await api<CadenceData>(
          path,
          { steps: ordered, owner, revision: initial.revision },
          "PATCH",
        ),
      );
    } catch (err) {
      setFailure((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <CrmDialog
      stable
      title="Cadência comercial"
      description={company.name}
      icon={CalendarClock}
      busy={busy}
      onClose={cancel}
      footer={
        <>
          <Button variant="outline" onClick={cancel} disabled={busy}>
            Cancelar
          </Button>
          <Button
            form="prospect-cadence"
            type="submit"
            disabled={busy || !dirty || (!!initial.stop && steps.length > 0)}
          >
            {busy ? "Salvando…" : "Salvar plano"}
          </Button>
        </>
      }
    >
      <form
        className={`${s.stack} ${c.form}`}
        id="prospect-cadence"
        onSubmit={submit}
      >
        <p className={s.meta}>
          Salvar o plano não dispara contatos. As etapas serão ordenadas pela
          data. Revise as permissões antes de qualquer contato.
        </p>
        {initial.stop && (
          <Notice
            error
            message={
              "Cadência interrompida · " +
              initial.stop +
              ". Resolva o bloqueio e revise as permissões antes de criar um novo plano."
            }
          />
        )}
        <Field label="Responsável pelo plano">
          <select
            required
            value={owner}
            onChange={(e) => {
              setOwner(e.target.value);
              setDirty(true);
            }}
          >
            <option value="">Selecione</option>
            {team.members.map((m) => (
              <option value={m.id} key={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </Field>
        {steps.map((step, i) => {
          const check = initial.checks[step.channel];
          return (
            <fieldset key={i} className={s.record}>
              <legend>Etapa {i + 1}</legend>
              <div className={s.grid}>
                <Field label="Canal">
                  <select
                    value={step.channel}
                    onChange={(e) =>
                      edit(i, { channel: e.target.value as Channel })
                    }
                  >
                    {Object.entries(channels).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Prazo local">
                  <input
                    type="datetime-local"
                    required
                    value={step.due}
                    onChange={(e) => edit(i, { due: e.target.value })}
                  />
                </Field>
              </div>
              {!initial.stop && (
                <p role="status" className="text-xs">
                  <strong>{labels[check.state]}</strong> · {check.reason}
                </p>
              )}
              <Field label="Objetivo">
                <input
                  required
                  maxLength={320}
                  value={step.action}
                  onChange={(e) => edit(i, { action: e.target.value })}
                  placeholder="Ex. Revisar interesse na proposta"
                />
              </Field>
              <Field label="Situação da etapa">
                <select
                  value={step.status}
                  onChange={(e) =>
                    edit(i, { status: e.target.value as typeof step.status })
                  }
                >
                  <option value="planned">Planejada</option>
                  <option value="done">Concluída</option>
                  <option value="skipped">Ignorada</option>
                </select>
              </Field>
              <Button
                variant="outline"
                size="sm"
                type="button"
                aria-label={"Remover etapa " + (i + 1)}
                onClick={() => {
                  setSteps(steps.filter((_, j) => j !== i));
                  setDirty(true);
                }}
              >
                <Trash2 size={14} aria-hidden />
                Remover etapa
              </Button>
            </fieldset>
          );
        })}
        <div className={c.addSteps}>
          {Object.entries(channels).map(([channel, label]) => (
            <Button
              key={channel}
              type="button"
              variant="outline"
              size="sm"
              disabled={steps.length >= 12}
              onClick={() => append(channel as Channel)}
            >
              <Plus size={14} aria-hidden />
              {label}
            </Button>
          ))}
        </div>
        <p className={s.meta}>{steps.length} de 12 etapas</p>
        <Notice error message={failure} />
      </form>
    </CrmDialog>
  );
}
