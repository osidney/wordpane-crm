"use client";
import { CreateLinkedTask } from "@/components/tasks/create-linked-task";
import { ProspectContactLinks } from "@/components/prospecting/contact-links";

import {SalesTools} from "./sales-tools";
import { BillingLink } from "@/components/asaas/billing-link";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import panel from "@/components/customer-panel.module.css";
import { BriefcaseBusiness, MessageSquareText, Pencil, Trash2, X } from "lucide-react";
import type {
  AnuncioDto,
  FichaDto,
  FichaValue,
  PriorityValue,
  StageDto,
} from "@/lib/types";
import { formatMoneyCents, parseMoneyToCents } from "@/lib/money";
import { cn, formatPhone } from "@/lib/utils";
import { AnuncioOrigen } from "@/components/anuncio-origen";
import { CustomerAvatar } from "@/components/inbox/customer-avatar";
import { ChannelBadge } from "@/components/channel-badge";
import { CHANNEL_LABEL } from "@/lib/channels";
import { FichaPanel } from "@/components/ficha-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LeadActivity } from "./lead-activity";
import { NextAction } from "./next-action";
import type { TeamDirectory } from "@/lib/work-queue";
import { PriorityPicker } from "./priority-picker";
import type { BoardLead } from "./pipeline-client";

/**
 * El trato, abierto, sin salir del tablero.
 *
 * Antes el clic en una tarjeta no hacía nada: para ver de quién era había que
 * irse a la bandeja y volver, y revisando una columna de quince eso son treinta
 * viajes. El cajón contesta la pregunta "¿quién es y cómo va?" en el sitio
 * donde uno la hace.
 */
export function LeadDrawer({
  team,onChanged,lead,destinations,
  stages,
  currency,
  onClose,
  onRemoved,
  onMoveStage,
  onAmount,
  onPriority,
}: {
  destinations:{id:string;name:string}[];team:TeamDirectory;onChanged:()=>Promise<void>;
  lead: BoardLead;
  stages: StageDto[];
  /** Moneda del negocio, para el lead que aún no tiene la suya. */
  currency: string;
  onClose: () => void;
  onRemoved: (leadId: string) => void;
  /** Pasa por el mismo camino que el arrastre: perder exige motivo. */
  onMoveStage: (stageId: string) => void;
  onAmount: (cents: number | null) => void;
  onPriority: (value: PriorityValue | null) => void;
}) {
  const [ficha, setFicha] = useState<FichaDto>({});
  // 018: de qué anuncio llegó; null si escribió por su cuenta.
  const [anuncio, setAnuncio] = useState<AnuncioDto | null>(null);
  const [monto, setMonto] = useState("");
  const [editandoMonto, setEditandoMonto] = useState(false);

  const removalDialog = useRef<HTMLDialogElement>(null);
  const [removing, setRemoving] = useState(false);
  const [removalError, setRemovalError] = useState("");

  async function removeLead() {
    if (removing) return;
    setRemoving(true);
    setRemovalError("");
    try {
      const response = await fetch(`/api/pipeline/leads/${encodeURIComponent(lead.id)}`, { method: "DELETE" });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error?.message || "Não foi possível remover a negociação do funil.");
      }
      removalDialog.current?.close();
      onRemoved(lead.id);
    } catch (error) {
      setRemovalError(error instanceof TypeError ? "Falha de conexão. Tente novamente." :
        error instanceof Error ? error.message : "Não foi possível remover a negociação do funil.");
      setRemoving(false);
    }
  }

  const contactId = lead.contact.id;
  const moneda = lead.currency ?? currency;

  const cargarFicha = useCallback(async () => {
    const detail = await fetch(`/api/contacts/${contactId}`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    setFicha(detail?.contact?.ficha ?? {});
    setAnuncio(detail?.anuncio ?? null);
  }, [contactId]);

  // Al abrir otro trato no puede asomarse el anuncio del anterior.
  useEffect(() => setAnuncio(null), [contactId]);

  useEffect(() => {
    setEditandoMonto(false);
    setMonto(lead.amountCents === null ? "" : (lead.amountCents / 100).toFixed(2).replace(".", ","));
    void cargarFicha();
  }, [cargarFicha, lead.amountCents]);

  // Escape cierra: un cajón que solo se cierra con el ratón estorba a quien
  // revisa el tablero con el teclado.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !removalDialog.current?.open) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function guardarFicha(patch: Record<string, FichaValue | null>) {
    setFicha((prev) => {
      const next = { ...prev };
      for (const [k, v] of Object.entries(patch)) {
        if (v === null) delete next[k];
        else next[k] = v;
      }
      return next;
    });
    await fetch(`/api/contacts/${contactId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ficha: patch }),
    }).catch(() => null);
    void cargarFicha();
  }

  const montoParseado = monto.trim() ? parseMoneyToCents(monto) : null;
  const montoInvalido = monto.trim().length > 0 && montoParseado === null;

  return (
    <>
      {/* Velo: cerrar tocando fuera es lo que uno intenta primero. */}
      <button
        aria-label="Fechar negociação"
        tabIndex={-1}
        onClick={onClose}
        className="fixed inset-0 z-40 bg-overlay"
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Negociação de ${lead.contact.name}`}
        className="fixed inset-y-0 right-0 z-50 flex w-[min(25rem,100vw)] flex-col border-l bg-popover shadow-pop"
      >
        <header className={panel.header}>
          <h3 className={panel.heading}>
            <span className={panel.headingIcon}><BriefcaseBusiness size={17} aria-hidden /></span>
            Negociação
          </h3>
          <button
            onClick={onClose}
            aria-label="Fechar painel da negociação"
            className={panel.close}
          >
            <X className="h-4 w-4" strokeWidth={1.7} />
          </button>
        </header>

        <div className={panel.body}>
          {/* Quién */}
          <section className={panel.identity}>
            <div className="flex items-center gap-3">
              <CustomerAvatar
                name={lead.contact.name}
                seed={lead.contact.id} channel={lead.contact.channel}
                size="lg"
              />
              <div className="min-w-0 flex-1">
                <p className={panel.name}>{lead.contact.name}</p>
            {lead.contact.formName && <span className="block truncate text-xs text-brand-text">Formulário · {lead.contact.formName}</span>}
            {lead.conversationId && <span className={panel.channel}><ChannelBadge channel={lead.contact.channel} />{CHANNEL_LABEL[lead.contact.channel]}{lead.contact.accountName && " · " + lead.contact.accountName}</span>}
                <p className="mt-0.5 text-xs text-text-3">
                  {formatPhone(lead.contact.phone)}
                </p>
              </div>
            </div>

            {lead.conversationId ? (
              <Link
                href={`/inbox?contact=${lead.contact.id}`}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-brand px-3 py-2 text-sm font-semibold text-brand-fg hover:bg-brand-hover"
              >
                <MessageSquareText className="h-4 w-4" /> Abrir conversa
              </Link>
            ) : (
              <p className="mt-3 text-xs text-text-3">
                Ainda não há conversa com este contato.
              </p>
            )}

            <div className={panel.offerActions}>
              <CreateLinkedTask className={panel.offerAction} kind="lead" id={lead.id} title={"Acompanhar negociação com " + lead.contact.name} />
              <ProspectContactLinks className={panel.offerAction} contactId={lead.contact.id} />
              <BillingLink className={panel.offerAction} leadId={lead.id} />
            </div>

            {anuncio && (
              <div className="mt-3">
                <AnuncioOrigen anuncio={anuncio} />
              </div>
            )}
          </section>

          {/* Cuánto */}
          <section className="border-b p-4">
            <p className="mb-2 kicker">
              Valor ({moneda})
            </p>
            {editandoMonto ? (
              <>
                <Input
                  autoFocus
                  value={monto}
                  onChange={(e) => setMonto(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !montoInvalido) {
                      setEditandoMonto(false);
                      onAmount(montoParseado);
                    }
                    if (e.key === "Escape") setEditandoMonto(false);
                  }}
                  placeholder="12.500,00"
                  aria-label="Valor da negociação"
                  className="h-8 text-sm"
                />
                <p className="mt-1 text-xs text-text-3">
                  {montoInvalido
                    ? "Valor inválido."
                    : montoParseado === null
                      ? "Deixe em branco para remover o valor."
                      : `Valor a salvar: ${formatMoneyCents(montoParseado, moneda)}`}
                </p>
                <div className="mt-2 flex gap-1.5">
                  <Button
                    size="sm"
                    disabled={montoInvalido}
                    onClick={() => {
                      setEditandoMonto(false);
                      onAmount(montoParseado);
                    }}
                  >
                    Salvar
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setEditandoMonto(false)}
                  >
                    Cancelar
                  </Button>
                </div>
              </>
            ) : (
              <button
                onClick={() => setEditandoMonto(true)}
                aria-label="Editar valor"
                className={panel.amount}
              >
                <span className={lead.amountCents === null ? "text-sm" : "text-xl font-semibold tabular-nums text-foreground"}>
                  {lead.amountCents === null ? "Sem valor · adicionar" : formatMoneyCents(lead.amountCents, moneda)}
                </span>
                <Pencil size={14} aria-hidden />
              </button>
            )}
          </section>

          <SalesTools key={lead.id+lead.stageId} suggestFollow={/proposta/i.test(stages.find(s=>s.id===lead.stageId)?.name??"")} lead={lead.id} stage={lead.stageId} conversation={lead.conversationId} amount={lead.currency==="BRL"?lead.amountCents:null}/>
          <NextAction key={lead.id+":"+lead.nextVersion} lead={lead} team={team} onChanged={onChanged}/>
          <LeadActivity key={lead.id} id={lead.id} version={lead.nextVersion} stage={lead.stageId} />
          {/* A quién llamar primero */}
          <section className="border-b p-4">
            <p className="mb-2 kicker">
              Prioridade
            </p>
            <PriorityPicker value={lead.priority} onChange={onPriority} />
          </section>

          {/* Dónde va */}
          <section className="border-b p-4">
            <p className="mb-2 kicker">
              Etapa
            </p>
            <div className="flex flex-wrap gap-1.5">
              {stages.map((s) => {
                const actual = s.id === lead.stageId;
                return (
                  <button
                    key={s.id}
                    onClick={() => !actual && onMoveStage(s.id)}
                    aria-pressed={actual}
                    aria-label={`Mover para ${s.name}`}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-xs transition-colors",
                      actual
                        ? "border-brand bg-brand-tint font-semibold text-brand-text"
                        : "border-border text-text-2 hover:bg-accent"
                    )}
                  >
                    {s.name}
                  </button>
                );
              })}
            </div>
          </section>

          {destinations.length>0 && <form className="space-y-2 border-b p-4" onSubmit={async e=>{e.preventDefault();const stageId=new FormData(e.currentTarget).get("to");
            const res=await fetch("/api/pipeline/leads/"+lead.id,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({stageId,transfer:true})}).catch(()=>null);
            if(res?.ok)await onChanged();else window.alert("Não foi possível transferir a oferta.");}}>
            <label className="block text-sm">Transferir para outro funil<select required defaultValue="" name="to" className="mt-1 block w-full rounded-md border bg-background p-2"><option value="">Escolher etapa</option>{destinations.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            <Button size="sm" variant="outline">Transferir oferta</Button></form>}
          {/* Qué se sabe */}
          <FichaPanel ficha={ficha} onSave={guardarFicha} />
          <div className="px-1 py-2">
            <Button size="sm" variant="ghost" className="text-danger-text" onClick={() => {
              setRemovalError("");
              removalDialog.current?.showModal();
            }}>
              <Trash2 size={15} aria-hidden /> Remover do funil
            </Button>
          </div>
        </div>
        <dialog ref={removalDialog} aria-labelledby="remove-lead-title" aria-describedby="remove-lead-description"
          onCancel={(event) => { if (removing) event.preventDefault(); }}
          className="m-auto w-[min(25rem,calc(100%-2rem))] rounded-2xl border bg-popover p-5 text-foreground shadow-pop backdrop:bg-overlay">
          <h3 id="remove-lead-title" className="text-lg font-bold">Remover do funil?</h3>
          <p id="remove-lead-description" className="mt-2 text-sm leading-relaxed text-text-2">
            A negociação de <strong>{lead.contact.name}</strong> será removida do pipeline.
            A próxima ação será encerrada. O contato, as conversas, o histórico e as cobranças continuam disponíveis.
          </p>
          {removalError && <p role="alert" className="mt-3 text-sm text-danger-text">{removalError}</p>}
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button size="sm" variant="outline" disabled={removing} onClick={() => removalDialog.current?.close()}>Cancelar</Button>
            <Button size="sm" variant="destructive" disabled={removing} onClick={() => void removeLead()}>
              {removing ? "Removendo…" : "Confirmar remoção"}
            </Button>
          </div>
        </dialog>
      </aside>
    </>
  );
}
