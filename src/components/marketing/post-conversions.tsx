"use client";

import { ChartSpline, RefreshCw } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { postConversions } from "@/server/marketing/post-conversions";

export function PostConversions({ id }: { id: string }) {
  const panel = useId();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [result, setResult] =
    useState<Awaited<ReturnType<typeof postConversions>>>();
  async function load() {
    setPending(true);
    try {
      setResult(await postConversions(id));
    } catch {
      setResult({
        message: "Não foi possível consultar as conversões. Tente novamente.",
      });
    } finally {
      setPending(false);
    }
  }
  const data = result?.data;
  return (
    <div className="w-full min-w-0">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-controls={panel}
          aria-expanded={open}
          onClick={() => {
            if (!open && !pending) void load();
            setOpen(!open);
          }}
        >
          <ChartSpline size={15} />
          Conversões da automação
        </Button>
        {open && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={pending}
            onClick={load}
          >
            <RefreshCw size={14} />
            Atualizar
          </Button>
        )}
      </div>
      <div
        id={panel}
        hidden={!open}
        className="mt-2 rounded-xl border bg-subtle p-3 text-xs"
      >
        <p role="status">
          {pending ? "Consultando conversões…" : result?.message}
        </p>
        {!pending && data && (
          <>
            <dl className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,125px),1fr))]">
              {[
                ["Comentários", data.comments],
                ["Gatilhos acionados", data.triggers],
                ["Respostas públicas", data.publicReplies],
                ["Directs enviados", data.directs],
                [
                  "Pessoas que responderam",
                  data.recipients
                    ? data.returns + " de " + data.recipients
                    : "—",
                ],
                ["Leads vinculados", data.leads],
                [
                  "Qualificados",
                  data.leads > data.withoutStage ? data.qualified : "—",
                ],
                ["Vendas ganhas", data.sales],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="text-base font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-3 border-t pt-2">
              Receita atribuída às vendas ganhas
              <strong className="block text-base text-brand-text">
                {data.revenue
                  .map(({ currency, cents }) =>
                    new Intl.NumberFormat("pt-BR", {
                      style: "currency",
                      currency,
                    }).format(cents / 100),
                  )
                  .join(" · ") ||
                  (data.sales ? "Valor indisponível" : "Sem vendas atribuídas")}
              </strong>
              {!!data.missingAmounts && (
                <p>
                  Vendas sem valor ou moeda, excluídas do total de receita —{" "}
                  {data.missingAmounts}
                </p>
              )}
              {!!data.withoutStage && (
                <p>
                  Leads sem etapa de qualificação configurada —{" "}
                  {data.withoutStage}
                </p>
              )}
            </div>
            <details className="mt-2">
              <summary className="cursor-pointer font-semibold">
                Como calculamos
              </summary>
              <p className="mt-2">
                Contamos os comentários do Instagram registrados no CRM e ainda
                disponíveis. Os envios são os confirmados para a regra
                vinculada. Cada pessoa conta uma vez se respondeu em até 7 dias,
                antes do próximo Direct de comentário na mesma conta.
              </p>
              <p className="mt-2">
                Cada lead vinculado conta uma vez por publicação. A primeira
                passagem pela etapa de qualificação e o primeiro ganho são
                atribuídos ao último comentário vinculado ao lead até 30 dias
                antes de cada evento. Só entram vendas ainda ganhas, pelo valor
                atual do negócio. O recebimento financeiro pode ser diferente. A
                atribuição por links é independente e pode incluir os mesmos
                leads.
              </p>
            </details>
          </>
        )}
      </div>
    </div>
  );
}
