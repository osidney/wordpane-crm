"use client";
import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import ui from "./cadence-panels.module.css";
import { ChevronDown, Receipt, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { channels, type Channel } from "@/lib/prospect-cadence";
import type { Budget } from "@/server/prospecting/cadence-budget";
import { api, Field, Notice, useData, when } from "./common";
import { AttemptReview } from "./attempt-review";

export const price = (cents: number | null) =>
  cents === null
    ? "Preço desconhecido"
    : (cents / 100).toLocaleString("pt-BR", {
        style: "currency",
        currency: "BRL",
      });
const delivery: Record<string, string> = {
  queued: "Na fila",
  sending: "Enviando",
  sent: "Aceita pelo provedor",
  delivered: "Entregue",
  read: "Lida",
  replied: "Respondida",
  failed: "Falha",
  skipped: "Não enviada",
  uncertain: "Sem confirmação",
  manual: "Discador solicitado",
};
const labels = { ...channels, ceiling: "Limite por plano" };
type Result = {
  budget: Budget;
  admin: boolean;
  more: boolean;
  items: {
    id: string;
    channel: Channel;
    delivery: string;
    own: boolean;
    created_at: string;
    estimated_cents: number | null;
  }[];
};
export function BudgetHistory({
  id,
  revision,
}: {
  id: string;
  revision: number;
}) {
  const path = "/api/prospecting/companies/" + id + "/execute";
  const [page, setPage] = useState(0),
    [reload, refresh] = useState(0);
  const { data, error } = useData<Result>(
    page ? path + "?history=" + page : null,
    revision + reload,
  );
  return (
    <details
      className={ui.panel}
      onToggle={(e) => {
        if (e.target === e.currentTarget) setPage(e.currentTarget.open ? 1 : 0);
      }}
    >
      <summary>
        <Receipt size={16} aria-hidden />
        Tentativas e custos <ChevronDown size={15} aria-hidden />
      </summary>
      <div className={ui.content}>
        <Notice error message={error} />
        {!data && !error && page > 0 && <p>Carregando tentativas…</p>}
        {data && (
          <>
            <div className={ui.row}>
              <span>
                {data.budget.ceiling === null
                  ? "Sem limite por plano"
                  : "Limite por plano · " + price(data.budget.ceiling)}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => refresh((n) => n + 1)}
              >
                Atualizar
              </Button>
            </div>
            {data.admin && (
              <Costs
                path={path}
                budget={data.budget}
                saved={() => refresh((n) => n + 1)}
              />
            )}
            {!data.items.length && <p>Nenhuma tentativa registrada.</p>}
            {data.items.map((e) => (
              <div key={e.id} className={ui.attempt}>
                <div className={ui.row}>
                  <strong>{channels[e.channel]}</strong>
                  <span className={ui.status} data-state={e.delivery}>
                    {delivery[e.delivery] ?? "Sem registro de entrega"}
                  </span>
                </div>
                <p className={ui.meta}>
                  {when(e.created_at)}
                  <br />
                  Estimativa · {price(e.estimated_cents)}
                </p>
                {(e.own || data.admin) && <AttemptReview id={e.id} />}
              </div>
            ))}
            {(page > 1 || data.more) && (
              <div className={ui.pages}>
                <PageControls page={page}
                  previous={<Button
                  size="sm"
                  type="button"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage(page - 1)}
                ><PageLeft aria-hidden/><span>Anterior</span></Button>}
                  next={<Button
                  size="sm"
                  type="button"
                  variant="outline"
                  disabled={!data.more}
                  onClick={() => setPage(page + 1)}
                ><span>Próxima</span><PageRight aria-hidden/></Button>} />
              </div>
            )}
          </>
        )}
      </div>
    </details>
  );
}
function Costs({
  path,
  budget,
  saved,
}: {
  path: string;
  budget: Budget;
  saved: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, fail] = useState(""),
    [notice, notify] = useState("");
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const fields = new FormData(e.currentTarget),
      next = { ...budget };
    for (const key of Object.keys(labels) as Array<keyof typeof labels>) {
      const value = String(fields.get(key)).trim();
      next[key] = value
        ? Math.round(Number(value.replace(",", ".")) * 100)
        : null;
    }
    setBusy(true);
    fail("");
    notify("");
    try {
      await api(path, next, "PATCH");
      saved();
      notify("Custos atualizados.");
    } catch (err) {
      fail((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className={ui.settings}>
      <summary>
        <SlidersHorizontal size={15} aria-hidden />
        Configurar custos de todas as cadências{" "}
        <ChevronDown size={15} aria-hidden />
      </summary>
      <form key={budget.revision} className={ui.form} onSubmit={submit}>
        <p>
          Estimativa por tentativa em reais, inclusive ligação manual. Vale para
          toda a organização. Deixe a tarifa vazia se desconhecida ou informe
          zero se gratuita.
        </p>
        <p>
          Sem limite preenchido, custos desconhecidos são permitidos. Com
          limite, cada plano bloqueia tentativas sem preço ou acima do saldo. O
          custo final substitui a estimativa no cálculo.
        </p>
        <div className={ui.fields}>
          {Object.entries(labels).map(([key, label]) => {
            const value = budget[key as keyof typeof labels];
            return (
              <Field label={label + " (R$)"} key={key}>
                <input
                  name={key}
                  inputMode="decimal"
                  pattern="[0-9]{1,7}([.,][0-9]{1,2})?"
                  title="Use até duas casas decimais, sem separador de milhares."
                  defaultValue={
                    value === null
                      ? ""
                      : (value / 100).toFixed(2).replace(".", ",")
                  }
                />
              </Field>
            );
          })}
        </div>
        <Notice error message={error} />
        <Notice message={notice} />
        <Button disabled={busy} type="submit" size="sm">
          Salvar para todas as cadências
        </Button>
      </form>
    </details>
  );
}
