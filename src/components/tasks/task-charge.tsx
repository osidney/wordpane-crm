"use client";

import { useState } from "react";
import Link from "next/link";
import { Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  formatBRL,
  methods,
  todayInBrazil,
  type BillingMethod,
  type Environment,
} from "@/server/asaas/types";
import { request } from "./model";
import styles from "./tasks.module.css";

type ChargeSetup = {
  environment: Environment | null;
  profile: { name: string; lastFour: string; version: string } | null;
  amountCents: number | null;
  contactId: string;
};
export function TaskCharge({
  leadId,
  onCreated,
}: {
  leadId: string;
  onCreated: (id: string) => void;
}) {
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [setup, setSetup] = useState<ChargeSetup | null>(null),
    [review, setReview] = useState(false);
  const [description, setDescription] = useState(""),
    [amount, setAmount] = useState(""),
    [date, setDate] = useState(todayInBrazil);
  const [method, setMethod] = useState<BillingMethod>("PIX");
  const endpoint = "/api/tasks/charges/" + encodeURIComponent(leadId);
  const cents = Math.round(Number(amount.replace(",", ".")) * 100);
  async function start() {
    setOpen(true);
    setBusy(true);
    setError("");
    setReview(false);
    setSetup(null);
    try {
      const info = await request<ChargeSetup>(endpoint);
      setSetup(info);
      setAmount(
        info.amountCents
          ? (info.amountCents / 100).toFixed(2).replace(".", ",")
          : "",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!setup?.environment || !setup.profile || busy) return;
    if (!review) {
      setReview(true);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { id } = await request<{ id: string }>(endpoint, "POST", {
        environment: setup.environment,
        profileVersion: setup.profile.version,
        amountCents: cents,
        description: description.trim(),
        dueDate: date,
        billingType: method,
        reviewed: true,
      });
      setOpen(false);
      onCreated(id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!open)
    return (
      <Button
        size="sm"
        type="button"
        variant="outline"
        onClick={() => void start()}
      >
        <Receipt size={14} />
        Preparar cobrança
      </Button>
    );
  return (
    <form
      className={styles.form}
      onSubmit={submit}
      aria-label="Preparar cobrança da negociação"
    >
      <strong>Preparar cobrança</strong>
      {busy && !setup && (
        <p role="status">Consultando cadastro de faturamento…</p>
      )}
      {setup && !setup.environment && (
        <p>Conecte uma conta em Configurações · Módulos · Cobranças (Asaas).</p>
      )}
      {setup?.environment && !setup.profile && (
        <p>
          Preencha os dados do pagador para emitir a cobrança.{" "}
          <Link
            className="text-brand-text underline"
            href={
              "/contacts/" +
              encodeURIComponent(setup.contactId) +
              "/faturamento"
            }
          >
            Abrir cadastro de faturamento
          </Link>
        </p>
      )}
      {setup?.environment && setup.profile && (
        <>
          <p>
            {setup.profile.name} · Documento final {setup.profile.lastFour} ·{" "}
            {setup.environment === "sandbox" ? "Teste" : "Produção"}
          </p>
          {review ? (
            <div className="space-y-1 rounded-lg bg-bg-2 p-3">
              <strong>{description.trim()}</strong>
              <p>
                {formatBRL(cents)} · {methods[method]} · Vencimento em{" "}
                {date.split("-").reverse().join("/")}
              </p>
              <p>
                {setup.environment === "production"
                  ? "O Asaas emitirá uma cobrança real e o valor será registrado na negociação. Avisos configurados diretamente no Asaas seguem as regras da conta."
                  : "O Asaas emitirá uma cobrança de teste."}{" "}
                O link ficará disponível para envio manual.
              </p>
            </div>
          ) : (
            <>
              <label>
                Descrição do serviço
                <input
                  required
                  maxLength={500}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </label>
              <div className={styles.formGrid}>
                <label>
                  Valor (R$)
                  <input
                    required
                    inputMode="decimal"
                    pattern="[0-9]+([,.][0-9]{1,2})?"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </label>
                <label>
                  Vencimento
                  <input
                    required
                    type="date"
                    min={todayInBrazil()}
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </label>
              </div>
              <label>
                Forma de pagamento
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value as BillingMethod)}
                >
                  {Object.entries(methods).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
        </>
      )}
      {error && (
        <p role="alert" className={styles.alert}>
          {error}
        </p>
      )}
      <div className={styles.formFooter}>
        <Button
          size="sm"
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => (review ? setReview(false) : setOpen(false))}
        >
          {review ? "Editar" : "Fechar"}
        </Button>
        {setup?.environment && setup.profile && (
          <Button
            type="submit"
            size="sm"
            disabled={
              busy || !description.trim() || !(cents > 0 && cents <= 2147483647)
            }
          >
            {busy
              ? "Gerando…"
              : review
                ? "Confirmar e gerar link"
                : "Revisar cobrança"}
          </Button>
        )}
      </div>
    </form>
  );
}
