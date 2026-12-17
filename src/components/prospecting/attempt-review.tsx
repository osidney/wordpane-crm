"use client";
import ui from "./cadence-panels.module.css";
import { ClipboardCheck } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { responses, objections, type ReviewData } from "@/lib/attempt-review";
import { api, Field, Notice, useData } from "./common";

export function AttemptReview({ id }: { id: string }) {
  const [open, set] = useState(false);
  return (
    <div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-expanded={open}
        onClick={() => set(!open)}
      >
        <ClipboardCheck size={15} aria-hidden />
        {open ? "Fechar revisão" : "Registrar resultado"}
      </Button>
      {open && <ReviewForm key={id} path={"/api/prospecting/attempts/" + id} />}
    </div>
  );
}
function ReviewForm({ path }: { path: string }) {
  const { data, error } = useData<ReviewData>(path);
  const [busy, setBusy] = useState(false);
  const [saved, save] = useState<ReviewData>();
  const [failure, fail] = useState("");
  const [result, choose] = useState<string>();
  const current = saved ?? data;
  if (!current)
    return error ? (
      <Notice error message={error} />
    ) : (
      <p role="status">Carregando resultado…</p>
    );
  const outcome = result ?? current.result ?? "";
  return (
    <form
      key={current.revision}
      className={ui.form}
      onSubmit={async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (busy) return;
        const fields = new FormData(e.currentTarget);
        const cost = String(fields.get("cost") ?? "").trim();
        setBusy(true);
        fail("");
        try {
          save(
            await api<ReviewData>(
              path,
              {
                revision: current.revision,
                result: outcome || null,
                objection: fields.get("objection") || null,
                agent: fields.get("agent") || null,
                ...(current.admin
                  ? {
                      finalCents: cost
                        ? Math.round(Number(cost.replace(",", ".")) * 100)
                        : null,
                    }
                  : {}),
              },
              "PATCH",
            ),
          );
        } catch (err) {
          fail(
            err instanceof Error
              ? err.message
              : "Não foi possível registrar o resultado.",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className={ui.fields}>
        <Field label="Atendimento">
          <select value={outcome} onChange={(e) => choose(e.target.value)}>
            <option value="">Sem avaliação</option>
            {Object.entries(responses).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        {outcome === "objection" && (
          <Field label="Principal objeção">
            <select
              required
              name="objection"
              defaultValue={current.objection ?? ""}
            >
              <option value="">Selecione</option>
              {Object.entries(objections).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Especialista que participou">
          <select
            name="agent"
            defaultValue={current.agent ?? ""}
          >
            <option value="">Sem IA informada</option>
            {current.agents.map((a) => (
              <option title={a.name} key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Field>
        {current.admin && (
          <Field label="Custo final conferido (R$)">
            <input
              name="cost"
              inputMode="decimal"
              pattern="[0-9]+([.,][0-9]{1,2})?"
              placeholder="Pendente"
              defaultValue={
                current.finalCents == null
                  ? ""
                  : (current.finalCents / 100).toFixed(2).replace(".", ",")
              }
            />
          </Field>
        )}
      </div>
      <p className={ui.help}>
        Registro interno para os indicadores. A permissão de contato é
        gerenciada separadamente.
      </p>
      <Button disabled={busy} type="submit" size="sm">
        Salvar resultado
      </Button>
      {failure ? (
        <Notice error message={failure} />
      ) : (
        saved && <p role="status">Resultado salvo.</p>
      )}
    </form>
  );
}
