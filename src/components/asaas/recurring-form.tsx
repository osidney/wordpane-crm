"use client";
import { CustomerPicker, type CustomerOptions } from "./customer-choice";
import { useState } from "react";
import Link from "next/link";
import { cycles, type Cycle } from "@/lib/recurring-billing";
import {
  formatBRL,
  methods,
  todayInBrazil,
  type BillingMethod,
  type Environment,
} from "@/server/asaas/types";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
export function RecurringForm({
  lead,
  environment,
  ready,
  initialAmount,
  conversation,
}: {
  lead: string;
  environment: Environment;
  ready: boolean;
  initialAmount: string;
  conversation: boolean;
}) {
  const [amount, setAmount] = useState(initialAmount),
    [description, setDescription] = useState(""),
    [cycle, setCycle] = useState<Cycle>("MONTHLY"),
    [due, setDue] = useState(todayInBrazil),
    [method, setMethod] = useState<BillingMethod>("PIX"),
    [notify, setNotify] = useState(
      conversation && environment === "production",
    );
  const [review, setReview] = useState(false),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const [choice, setChoice] = useState<CustomerOptions | null>(null);
  const [selectedCustomer, selectCustomer] = useState("");
  const cents = Math.round(Number(amount.replace(",", ".")) * 100);
  return (
    <section className="rounded-xl border p-4">
      <h2 className="font-semibold">
        Nova cobrança recorrente
      </h2>
      <Link
        href="/recorrencias?aba=assinaturas"
        className="my-2 inline-block text-sm text-brand-text underline"
      >
        Ver recorrências e MRR
      </Link>
      {!ready ? (
        <p>
          Preencha o cadastro de faturamento do cliente para criar a assinatura.
        </p>
      ) : (
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setMessage("");
            if (!review) {
              setReview(true);
              return;
            }
            setBusy(true);
            try {
              const res = await fetch("/api/asaas/recorrencias", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({
                  lead,
                  environment,
                  amountCents: cents,
                  description,
                  cycle,
                  dueDate: due,
                  billingType: method,
                  notify,
                  selectedCustomer: selectedCustomer || undefined,
                }),
              });
              const result = await res.json();
              selectCustomer("");
              setChoice(null);
              if (result.error?.code === "customer_choice") {
                setChoice(result.error);
                return;
              }
              if (!res.ok)
                throw Error(
                  result.error?.message || "Falha ao criar assinatura.",
                );
              setMessage("Assinatura confirmada no Asaas.");
              setReview(false);
              setDescription("");
            } catch (error) {
              setMessage(
                error instanceof Error
                  ? error.message
                  : "Confira a solicitação em Recorrências.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <fieldset disabled={review || busy} className="space-y-3 text-sm">
            <label className="block">
              Serviço recorrente
              <Input
                required
                maxLength={500}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label>
                Valor por ciclo (R$)
                <Input
                  required
                  pattern="[0-9]{1,8}([,.][0-9]{1,2})?"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </label>
              <label>
                Primeiro vencimento
                <Input
                  required
                  type="date"
                  min={todayInBrazil()}
                  value={due}
                  onChange={(e) => setDue(e.target.value)}
                />
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label>
                Frequência
                <select
                  className="block w-full rounded border bg-background p-2"
                  value={cycle}
                  onChange={(e) => setCycle(e.target.value as Cycle)}
                >
                  {Object.entries(cycles).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Pagamento
                <select
                  className="block w-full rounded border bg-background p-2"
                  value={method}
                  onChange={(e) => setMethod(e.target.value as BillingMethod)}
                >
                  {Object.entries(methods).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {environment === "production" && conversation && (
              <label className="flex gap-2">
                <input
                  type="checkbox"
                  checked={notify}
                  onChange={(e) => setNotify(e.target.checked)}
                />
                Enviar cada nova fatura por WhatsApp ao receber o evento do
                Asaas
              </label>
            )}
          </fieldset>
          {review && (
            <p className="rounded-lg bg-secondary p-3 text-sm">
              {environment === "production" ? "Produção" : "Teste"} ·{" "}
              {formatBRL(cents)} · {cycles[cycle]} · {methods[method]} · a
              partir de {due.split("-").reverse().join("/")}
            </p>
          )}
          {choice && <CustomerPicker choice={choice} selected={selectedCustomer} onSelect={selectCustomer} busy={busy} />}
          <Button disabled={busy || Boolean(choice && !selectedCustomer) || !(cents > 0 && cents <= 2147483647)}>
            {busy
              ? "Criando…"
              : review
                ? choice ? "Vincular e confirmar assinatura" : "Confirmar assinatura"
                : "Revisar assinatura"}
          </Button>{" "}
          {review && (
            <Button
              variant="ghost"
              type="button"
              disabled={busy}
              onClick={() => { setReview(false); setChoice(null); selectCustomer(""); }}
            >
              Editar
            </Button>
          )}
        </form>
      )}
      {message && (
        <p role="status" className="mt-2 text-sm">
          {message}
        </p>
      )}
    </section>
  );
}
