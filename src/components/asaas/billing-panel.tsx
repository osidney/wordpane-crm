"use client";
import { CustomerPicker, type CustomerOptions } from "./customer-choice";
import {RecurringForm} from "./recurring-form";
import {ProfileForm} from "./profile-form";
import type {BillingDetails} from "@/lib/billing-profile";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, ExternalLink, ReceiptText, Repeat2, ContactRound } from "lucide-react";
import { useState } from "react";
import type { BillingView } from "@/server/asaas/charges";
import {
  formatBRL,
  invoiceHref,
  methods,
  paymentButtonLabel,
  paymentSummary,
  todayInBrazil,
  type BillingMethod,
  type ChargeInput,
  type OfferTerms,
} from "@/server/asaas/types";
import { Button, buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { Input } from "@/components/ui/input";

const statuses: Record<string, string> = {
  PENDING: "Em aberto",
  RECEIVED: "Recebida",
  CONFIRMED: "Pagamento confirmado",
  OVERDUE: "Vencida",
  REFUNDED: "Estornada",
  RECEIVED_IN_CASH: "Recebida em dinheiro",
  REFUND_REQUESTED: "Estorno solicitado",
  REFUND_IN_PROGRESS: "Estorno em andamento",
  CHARGEBACK_REQUESTED: "Contestada",
  CHARGEBACK_DISPUTE: "Contestação em análise",
  AWAITING_CHARGEBACK_REVERSAL: "Aguardando reversão",
  DUNNING_REQUESTED: "Negativação solicitada",
  DUNNING_RECEIVED: "Negativação recebida",
  AWAITING_RISK_ANALYSIS: "Em análise",
  AUTHORIZED: "Autorizada",
  DELETED: "Removida",
};
const deliveryLabels = {
  held: "Link preparado na tarefa",
  sent: "Enviada pelo WhatsApp",
  pending: "Envio pendente",
  sending: "Aguardando confirmação do envio",
  uncertain: "Confira se o link chegou na conversa",
};
export function BillingPanel({
  leadId,
  initial,
  accepted,
  inConversation = false,
  onUpdated,
}: {
  leadId: string;
  initial: BillingView;
  accepted?:{title:string;cents:number};
  inConversation?: boolean;
  onUpdated?: () => void;
}) {
  const [data, setData] = useState(initial);
  const [profileEditor,setProfileEditor] = useState<{profile: BillingDetails|null;linked:boolean}|null>(null);
  async function openProfile() {
    try {
      const path="/api/contacts/"+encodeURIComponent(data.lead.contactId);
      const [billing,portal]=await Promise.all([fetch(path+"/billing"),fetch(path+"/clientfence").catch(()=>null)]);
      if(!billing.ok) throw Error();
      const detail=await billing.json();
      const linked=portal?.ok && (await portal.json()).clientId;
      setProfileEditor({profile:detail.profile,linked:Boolean(linked)});
    } catch {setNotice("Não foi possível abrir o cadastro de faturamento.");}
  }
  const [amount, setAmount] = useState(
    accepted ? (accepted.cents/100).toFixed(2).replace(".",",") : initial.lead.amountCents !== null &&
      (!initial.lead.currency || initial.lead.currency === "BRL")
      ? (initial.lead.amountCents / 100).toFixed(2).replace(".", ",")
      : ""
  );
  const [name, setName] = useState(initial.lead.name);
  const [document, setDocument] = useState("");
  const [description, setDescription] = useState(accepted?.title??"");
  const [date, setDate] = useState(todayInBrazil);
  const [method, setMethod] = useState<BillingMethod>("PIX");
  const [kind, setKind] = useState<"single" | "recurring">("single");
  const [review, setReview] = useState<ChargeInput | null>(null);
  const [choice, setChoice] = useState<(CustomerOptions & {chargeId:string}) | null>(null);
  const [selectedCustomer, selectCustomer] = useState("");
  const [notice, setNotice] = useState("");
  const [removing,setRemoving] = useState<string|null>(null);
  const [busy, setBusy] = useState(false);
  const url = `/api/asaas/leads/${encodeURIComponent(leadId)}`;
  async function perform(
    body:
      | ChargeInput
      | { action: "authorize"; terms: OfferTerms | null }
      | { action: "resume" | "removeDraft" | "cancelPayment"; chargeId: string; selectedCustomer?: string }
  ) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    setChoice(null);
    selectCustomer("");
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          body.action === "create" && data.profile
            ? { ...body, action: "saved", profileVersion: data.profile.version }
            : body
        ),
      });
      const result = await r.json();
      if (result.error?.code === "customer_choice" && result.error.chargeId) {
        setChoice(result.error);
        throw new Error("Selecione o cadastro na tentativa em preparação abaixo.");
      }
      if (!r.ok)
        throw new Error(
          result.error?.message || "Não foi possível concluir a operação."
        );
      setData(result);
      setRemoving(null);
      onUpdated?.();
      setReview(null);
      setDocument("");
      setNotice(
        result.localSimulator
          ? "Histórico da simulação atualizado."
          : "Histórico atualizado."
      );
    } catch (err) {
      setNotice(
        err instanceof Error
          ? err.message
          : "Confira o histórico antes de repetir."
      );
      setReview(null);
      await fetch(url)
        .then(async (r) => {
          if (r.ok) setData(await r.json());
        })
        .catch(() => {});
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={inConversation ? undefined : "h-full overflow-auto bg-subtle"}>
      <main className={`mx-auto max-w-3xl space-y-3 p-3 ${inConversation ? "sm:p-5" : "sm:p-6"}`}>
        {!inConversation && (
          <PageHeader className="rounded-2xl border bg-card p-4" icon={ReceiptText} title="Cobranças da oferta"
            description={[data.lead.name, data.lead.phone].filter(Boolean).join(" · ")}
            actions={
              <Link className={buttonVariants({ variant: "outline", size: "sm" })} href="/pipeline">
                <ArrowLeft size={15} aria-hidden /> Voltar ao funil de vendas
              </Link>
            }
          />
        )}
        {data.localSimulator && (
          <p className="rounded-lg border border-brand-soft bg-brand-tint px-3 py-2 text-xs font-medium text-brand-text">
            Simulador local · faturas e mensagens de WhatsApp fictícias
          </p>
        )}
        <section className="space-y-2 rounded-xl border bg-card p-4 text-sm">
          <h2 className="flex items-center gap-2 font-semibold">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-tint text-brand-text">
              <ContactRound size={16} aria-hidden />
            </span>
            Dados de faturamento
          </h2>
          <p>
            {data.profile
              ? data.profile.name +
                " · documento final " +
                data.profile.lastFour
              : "Pagador ainda sem cadastro."}
          </p>
          {inConversation ? profileEditor ? <div className="space-y-2 pt-2">
            <Button size="sm" variant="ghost" onClick={()=>setProfileEditor(null)}>Fechar cadastro</Button>
            <ProfileForm contactId={data.lead.contactId} linkedPortal={profileEditor.linked} initial={profileEditor.profile} onSaved={async()=>{
              try {
                const r=await fetch("/api/asaas/leads/"+encodeURIComponent(leadId),{cache:"no-store"});
                if(!r.ok) throw Error();
                setData(await r.json());setProfileEditor(null);
              } catch {setNotice("Cadastro salvo. Reabra as cobranças para atualizar os dados.");}
            }}/>
          </div> : <Button type="button" variant="outline" size="sm" onClick={()=>void openProfile()}>Abrir cadastro de faturamento</Button> : <Link
            className={buttonVariants({ variant: "outline", size: "sm" })}
            href={`/contacts/${data.lead.contactId}/faturamento`}
          >
            Abrir cadastro de faturamento
          </Link>}
        </section>
        {data.authorization && (
          <section className="space-y-2 rounded-lg border p-3 text-sm">
            <strong>Cobrança autorizada para o agente</strong>
            <p>
              {data.authorization.description} ·{" "}
              {formatBRL(data.authorization.amountCents)} ·{" "}
              {methods[data.authorization.billingType]} ·{" "}
              {data.authorization.dueDate.split("-").reverse().join("/")}
            </p>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void perform({ action: "authorize", terms: null })}
            >
              Revogar autorização
            </Button>
          </section>
        )}
        {data.environment && (
          <fieldset className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2">
            <legend className="mb-2 text-sm font-semibold">Tipo de cobrança</legend>
            {([
              { value: "single", label: "Cobrança avulsa", detail: "Pagamento único", Icon: ReceiptText },
              { value: "recurring", label: "Cobrança recorrente", detail: "Assinatura por período", Icon: Repeat2 },
            ] as const).map(({ value, label, detail, Icon }) => (
              <label key={value} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 focus-within:ring-2 focus-within:ring-brand-soft ${kind === value ? "border-brand-text bg-brand-tint" : "bg-card hover:bg-subtle"}`}>
                <input className="sr-only" type="radio" name="charge-kind" value={value} checked={kind === value} onChange={() => setKind(value)} />
                <Icon aria-hidden className="size-5 shrink-0 text-brand-text" />
                <span className="min-w-0"><strong className="block text-sm">{label}</strong><span className="text-xs text-text-2">{detail}</span></span>
                {kind === value && <CheckCircle2 aria-hidden className="ml-auto size-4 shrink-0 text-brand-text" />}
              </label>
            ))}
          </fieldset>
        )}
        {data.environment && <div hidden={kind !== "recurring"}><RecurringForm lead={leadId} environment={data.environment} ready={Boolean(data.profile)} initialAmount={amount} conversation={Boolean(data.lead.conversationId)} /></div>}
        <div hidden={kind !== "single"}>
        {!data.environment ? (
          <p className="rounded-md border p-3 text-sm">
            Para emitir cobranças,{" "}
            <Link className="text-brand-text underline" href="/settings/asaas">
              conecte sua conta Asaas
            </Link>
            .
          </p>
        ) : data.lead.amountCents !== null &&
          data.lead.currency &&
          data.lead.currency !== "BRL" ? (
          <p className="text-sm">
            Esta oferta está em {data.lead.currency}. As cobranças Asaas são
            emitidas em reais.
          </p>
        ) : (data.environment === "production" || !data.lead.conversationId) &&
          !["uazapi", "meta"].includes(data.lead.channelState) ? (
          <div className="space-y-2 rounded-lg border bg-subtle p-3 text-sm">
            {data.lead.channelState === "needs_template" ? (
              <>
                <p>
                  Na API oficial do WhatsApp, o cliente precisa responder antes
                  de receber o link da cobrança. Em Contatos, inicie a conversa
                  com um modelo aprovado e aguarde a resposta.
                </p>
                <Link className="text-brand-text underline" href="/contacts">
                  Abrir contatos
                </Link>
              </>
            ) : data.lead.channelState === "needs_phone" ? (
              <p>
                Informe um telefone válido com o código do país para iniciar a
                conversa pela Uazapi.
              </p>
            ) : (
              <>
                <p>
                  Conecte seu provedor de WhatsApp para enviar o link desta
                  cobrança.
                </p>
                <Link
                  className="text-brand-text underline"
                  href="/settings/whatsapp"
                >
                  Configurar WhatsApp
                </Link>
              </>
            )}
          </div>
        ) : review ? (
          <section className="space-y-3 rounded-xl border bg-card p-4">
            <h2 className="font-semibold">
              Confirmar{" "}
              {data.localSimulator
                ? "simulação"
                : review.environment === "sandbox"
                  ? "cobrança de teste"
                  : "emissão e envio"}
            </h2>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              <dt>Pagador</dt>
              <dd>
                {review.customerName} · documento final{" "}
                {review.cpfCnpj.slice(-4)}
              </dd>
              <dt>WhatsApp</dt>
              <dd>
                {data.lead.name} · {data.lead.phone || "conversa do contato"}
              </dd>
              <dt>Serviço</dt>
              <dd>{review.description}</dd>
              <dt>Valor da oferta</dt>
              <dd>{formatBRL(review.amountCents)}</dd>
              <dt>Pagamento</dt>
              <dd>{methods[review.billingType]}</dd>
              <dt>Vencimento</dt>
              <dd>{review.dueDate.split("-").reverse().join("/")}</dd>
            </dl>
            {data.lead.channelState === "uazapi" && (
              <figure className="space-y-2">
                <figcaption className="text-sm font-medium">
                  Prévia no WhatsApp
                </figcaption>
                <div className="max-w-sm overflow-hidden rounded-lg border bg-secondary">
                  <p className="whitespace-pre-wrap break-words p-3 text-sm">
                    {paymentSummary(review)}
                  </p>
                  <div className="flex items-center justify-center gap-2 border-t py-2 text-sm font-semibold text-brand-text">
                    <ExternalLink className="size-4" aria-hidden="true" />
                    {paymentButtonLabel}
                  </div>
                </div>
              </figure>
            )}
            <p className="text-sm text-text-2">
              {data.localSimulator && review.environment === "production"
                ? "A fatura e a entrega pelo WhatsApp serão simuladas neste computador."
                : review.environment === "sandbox"
                  ? "O Asaas emitirá uma fatura de teste. O envio pelo WhatsApp fica desativado no sandbox."
                  : "O valor será salvo na oferta. O Asaas emitirá uma fatura real e o CRM enviará o link nesta conversa."}
            </p>
            <div className="flex gap-2">
              <Button disabled={busy} onClick={() => void perform(review)}>
                {busy
                  ? "Processando…"
                  : review.environment === "sandbox"
                    ? "Emitir no sandbox"
                    : data.localSimulator
                      ? "Simular emissão e envio"
                      : "Emitir e enviar pelo WhatsApp"}
              </Button>
              <Button
                disabled={busy}
                variant="ghost"
                onClick={() => setReview(null)}
              >
                Editar
              </Button>
            </div>
          </section>
        ) : (
          <form
            className="space-y-3 rounded-xl border bg-card p-4"
            onSubmit={(e) => {
              e.preventDefault();
              setNotice("");
              if (!data.environment) return;
              const value = amount.replace(",", ".");
              if (
                !/^\d{1,8}(\.\d{1,2})?$/.test(value) ||
                Number(value) <= 0 ||
                Number(value) > 21474836.47
              ) {
                setNotice(
                  "Informe um valor válido em reais, com até duas casas decimais."
                );
                return;
              }
              setReview({
                action: "create",
                environment: data.environment,
                customerName: data.profile?.name ?? name.trim(),
                cpfCnpj: data.profile?.lastFour ?? document.replace(/\D/g, ""),
                description: description.trim(),
                amountCents: Math.round(Number(value) * 100),
                dueDate: date,
                billingType: method,
              });
            }}
          >
            <h2 className="font-semibold">
              {data.localSimulator
                ? "Simular cobrança"
                : data.environment === "sandbox"
                  ? "Nova cobrança de teste"
                  : "Nova cobrança avulsa"}
            </h2>
            {!data.profile && (
              <>
                <label className="block text-sm">
                  Nome do pagador
                  <Input
                    required
                    minLength={2}
                    maxLength={200}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <label className="block text-sm">
                  CPF ou CNPJ do pagador
                  <Input
                    required
                    inputMode="numeric"
                    maxLength={18}
                    autoComplete="off"
                    mask="document" value={document}
                    onChange={(e) => setDocument(e.target.value)}
                  />
                </label>
              </>
            )}
            <label className="block text-sm">
              Descrição do serviço
              <Input
                required
                maxLength={500}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </label>
            <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
              <label className="text-sm">
                Valor da oferta (R$)
                <Input
                  required
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </label>
              <label className="text-sm">
                Vencimento
                <Input
                  required
                  type="date"
                  min={todayInBrazil()}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </label>
            </div>
            <label className="block text-sm">
              Forma de pagamento
              <select
                className="block w-full rounded-md border bg-background p-2"
                value={method}
                onChange={(e) => setMethod(e.target.value as BillingMethod)}
              >
                {Object.entries(methods).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy}>Revisar cobrança</Button>
              <Button
                type="button"
                variant="outline"
                disabled={
                  busy ||
                  !description.trim() ||
                  !data.environment ||
                  data.lead.amountCents !==
                    Math.round(Number(amount.replace(",", ".")) * 100)
                }
                onClick={() =>
                  data.environment &&
                  void perform({
                    action: "authorize",
                    terms: {
                      environment: data.environment,
                      amountCents: Math.round(
                        Number(amount.replace(",", ".")) * 100
                      ),
                      description,
                      dueDate: date,
                      billingType: method,
                    },
                  })
                }
              >
                Autorizar agente a cobrar
              </Button>
            </div>
          </form>
        )}
        </div>
        {notice && (
          <p role="status" className="rounded-md border p-3 text-sm">
            {notice}
          </p>
        )}
        <section className="space-y-2 rounded-xl border bg-card p-4">
          <h2 className="flex items-center gap-2 font-semibold">
            <ReceiptText size={17} aria-hidden className="text-brand-text" /> Histórico da oferta
          </h2>
          {!data.charges.length && (
            <p className="text-sm text-text-2">Nenhuma cobrança emitida.</p>
          )}
          {data.charges.map((c) => {
            const cancelled = c.paymentStatus === "DELETED";
            const draft = c.createState === "draft" || c.createState === "rejected";
            const canRemove = !cancelled && (draft || (c.environment === data.environment && c.delivery !== "sending" &&
              (c.createState === "requested" || ["PENDING","OVERDUE"].includes(c.paymentStatus ?? ""))));
            const href = !cancelled && invoiceHref(c.invoiceUrl, data.localSimulator);
            return (
              <article
                key={c.id}
                id={"charge-"+c.id}
                className="space-y-2 rounded-lg border bg-subtle p-3 text-sm"
              >
                <div className="flex flex-wrap justify-between gap-2">
                  <strong className="min-w-0 break-words">{c.description}</strong>
                  {c.agentIssued && <span>Emitida pelo agente</span>}
                  <span>{formatBRL(c.amountCents)}</span>
                </div>
                <p className="text-text-2">
                  {methods[c.billingType]} ·{" "}
                  {c.dueDate.split("-").reverse().join("/")} ·{" "}
                  {c.paymentStatus
                    ? (statuses[c.paymentStatus] ?? c.paymentStatus)
                    : c.createState === "rejected"
                      ? "Recusada — revise os dados"
                      : c.createState === "requested"
                        ? "Aguardando o Asaas"
                        : "Em preparação"}
                </p>
                {!cancelled && <p>
                  {c.environment === "sandbox"
                    ? "Sandbox · sem envio ao cliente"
                    : data.localSimulator
                      ? `Simulação · ${deliveryLabels[c.delivery]}`
                      : deliveryLabels[c.delivery]}
                </p>}
                {choice?.chargeId === c.id && c.createState === "draft" && !cancelled && (
                  <div>
                    <CustomerPicker choice={choice} selected={selectedCustomer} onSelect={selectCustomer} busy={busy} />
                    <Button size="sm" disabled={busy || !selectedCustomer}
                      onClick={() => void perform({action:"resume", chargeId:c.id, selectedCustomer})}>
                      {data.localSimulator ? "Vincular e simular envio" : c.environment === "sandbox"
                        ? "Vincular e emitir no sandbox" : "Vincular, emitir e enviar pelo WhatsApp"}
                    </Button>
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-3">
                  {href && (
                    <a
                      className={buttonVariants({ variant: "outline", size: "sm" })}
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {data.localSimulator
                        ? "Abrir fatura simulada"
                        : "Abrir fatura"}
                    </a>
                  )}
                  {!cancelled && c.environment === data.environment &&
                    choice?.chargeId !== c.id && c.createState !== "rejected" &&
                    (c.createState !== "ready" ||
                      (c.environment === "production" &&
                        c.delivery !== "sent")) && (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          void perform({ action: "resume", chargeId: c.id })
                        }
                      >
                        {c.environment === "sandbox"
                          ? "Consultar emissão"
                          : c.delivery === "uncertain" ||
                              c.delivery === "sending"
                            ? "Verificar envio"
                            : c.createState === "draft" && c.delivery !== "held" ? "Retomar emissão e envio" : c.delivery === "held" ? "Enviar pelo WhatsApp" : "Consultar e concluir envio"}
                      </Button>
                    )}
                  {canRemove && removing !== c.id && <Button size="sm" variant="ghost" className="text-danger-text" disabled={busy}
                    onClick={()=>setRemoving(c.id)}>{draft ? "Remover tentativa" : "Cancelar cobrança"}</Button>}
                </div>
                {canRemove && removing === c.id && <div className="space-y-2 rounded-md border p-3">
                  <p>{draft ? "Remover esta tentativa do histórico do CRM?" : "Cancelar esta cobrança no Asaas e desativar o link de pagamento?"} {formatBRL(c.amountCents)} · {methods[c.billingType]}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" disabled={busy} onClick={()=>setRemoving(null)}>Voltar</Button>
                    <Button size="sm" variant="destructive" disabled={busy} onClick={()=>void perform({action:draft?"removeDraft":"cancelPayment",chargeId:c.id})}>{draft?"Confirmar remoção":"Confirmar cancelamento"}</Button>
                  </div>
                </div>}
              </article>
            );
          })}
        </section>
      </main>
    </div>
  );
}
