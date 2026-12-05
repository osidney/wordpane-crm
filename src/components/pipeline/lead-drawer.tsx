"use client";
import { CreateLinkedTask } from "@/components/tasks/create-linked-task";
import { ProspectContactLinks } from "@/components/prospecting/contact-links";
import { ProfileDialog } from "@/components/contacts/profile-dialog";
import { ConversationProposals } from "@/components/proposals/conversation-proposals";
import { FencePanel } from "@/components/clientfence/panel";
import { SalesTools } from "./sales-tools";
import { BillingLink } from "@/components/asaas/billing-link";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import panel from "@/components/customer-panel.module.css";
import {
  BriefcaseBusiness,
  ContactRound,
  MessageSquareText,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import { LeadActivity } from "./lead-activity";
import { NextAction } from "./next-action";
import type { TeamDirectory } from "@/lib/work-queue";
import { PriorityPicker } from "./priority-picker";
import type { BoardLead } from "./pipeline-client";

type DrawerTab = "atendimento" | "comercial" | "ficha";

const DRAWER_TABS: { id: DrawerTab; label: string }[] = [
  { id: "atendimento", label: "Atendimento" },
  { id: "comercial", label: "Comercial" },
  { id: "ficha", label: "Ficha e Notas" },
];

export type LeadDrawerProps = {
  destinations: { id: string; name: string }[];
  team: TeamDirectory;
  onChanged: () => Promise<void>;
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
};

/**
 * El trato, abierto, sin salir del tablero.
 *
 * Antes el clic en una tarjeta no hacía nada: para ver de quién era había que
 * irse a la bandeja y volver, y revisando una columna de quince eso son treinta
 * viajes. El cajón contesta la pregunta "¿quién es y cómo va?" en el sitio
 * donde uno la hace.
 */
export function LeadDrawer({
  team,
  onChanged,
  lead,
  destinations,
  stages,
  currency,
  onClose,
  onRemoved,
  onMoveStage,
  onAmount,
  onPriority,
}: LeadDrawerProps) {
  const [activeTab, setActiveTab] = useState<DrawerTab>("atendimento");
  const [openingProfile, setOpeningProfile] = useState(false);

  const [ficha, setFicha] = useState<FichaDto>({});
  const [notes, setNotes] = useState("");
  const [savedNotes, setSavedNotes] = useState("");
  const [notesLoaded, setNotesLoaded] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesStatus, setNotesStatus] = useState<"idle" | "saved" | "error">("idle");
  const [aiPaused, setAiPaused] = useState(false);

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
      const response = await fetch(`/api/pipeline/leads/${encodeURIComponent(lead.id)}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error?.message || "Não foi possível remover a negociação do funil.");
      }
      removalDialog.current?.close();
      onRemoved(lead.id);
    } catch (error) {
      setRemovalError(
        error instanceof TypeError
          ? "Falha de conexão. Tente novamente."
          : error instanceof Error
            ? error.message
            : "Não foi possível remover a negociação do funil."
      );
      setRemoving(false);
    }
  }

  const contactId = lead.contact.id;
  const moneda = lead.currency ?? currency;

  const cargarFicha = useCallback(
    async (includeNotes = false) => {
      const detail = await fetch(`/api/contacts/${contactId}`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
      setFicha(detail?.contact?.ficha ?? {});
      setAnuncio(detail?.anuncio ?? null);
      if (detail?.contact) {
        setAiPaused(Boolean(detail.contact.aiPaused));
        if (includeNotes) {
          const loadedNotes: string = detail.contact.notes ?? "";
          setNotes(loadedNotes);
          setSavedNotes(loadedNotes);
          setNotesStatus("idle");
        }
      }
      if (includeNotes) setNotesLoaded(true);
    },
    [contactId]
  );

  // Al abrir otro trato no puede asomarse el anuncio ni las notas del anterior.
  useEffect(() => {
    setAnuncio(null);
    setNotes("");
    setSavedNotes("");
    setNotesLoaded(false);
    setNotesStatus("idle");
    void cargarFicha(true);
  }, [contactId, cargarFicha]);

  useEffect(() => {
    setEditandoMonto(false);
    setMonto(
      lead.amountCents === null ? "" : (lead.amountCents / 100).toFixed(2).replace(".", ",")
    );
  }, [lead.amountCents, lead.id]);

  // Escape cierra: un cajón que solo se cierra con el ratón estorba a quien
  // revisa el tablero con el teclado, pero respeta diálogos modales abiertos encima.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (removalDialog.current?.open || openingProfile) return;
      if (document.querySelector('dialog[open], [role="dialog"]:not([data-lead-drawer])')) return;
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, openingProfile]);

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
    void cargarFicha(false);
  }

  const notesDirty = notesLoaded && notes !== savedNotes;

  async function guardarNotas(valueToSave = notes) {
    if (!notesLoaded || savingNotes || valueToSave === savedNotes) return;
    setSavingNotes(true);
    setNotesStatus("idle");
    const res = await fetch(`/api/contacts/${contactId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ notes: valueToSave }),
    }).catch(() => null);
    setSavingNotes(false);
    if (res?.ok) {
      setSavedNotes(valueToSave);
      setNotesStatus("saved");
    } else {
      setNotesStatus("error");
    }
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
        data-lead-drawer=""
        role="dialog"
        aria-modal="true"
        aria-label={`Negociação de ${lead.contact.name}`}
        className="fixed inset-y-0 right-0 z-50 flex w-[min(25rem,100vw)] flex-col border-l bg-popover shadow-pop"
      >
        <header className={panel.header}>
          <h3 className={panel.heading}>
            <span className={panel.headingIcon}>
              <BriefcaseBusiness size={17} aria-hidden />
            </span>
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
          {/* Topo sempre visível: identidade + ações rápidas */}
          <section className={panel.identity}>
            <div className="flex items-start gap-3">
              <CustomerAvatar
                name={lead.contact.name}
                seed={lead.contact.id}
                channel={lead.contact.channel}
                size="lg"
              />
              <div className="min-w-0 flex-1">
                <p className={panel.name}>{lead.contact.name}</p>
                {lead.contact.formName && (
                  <span className="block truncate text-xs text-brand-text">
                    Formulário · {lead.contact.formName}
                  </span>
                )}
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  {lead.conversationId && (
                    <span className={panel.channel}>
                      <ChannelBadge channel={lead.contact.channel} />
                      {CHANNEL_LABEL[lead.contact.channel]}
                      {lead.contact.accountName && " · " + lead.contact.accountName}
                    </span>
                  )}
                  <span className="text-xs text-text-3">
                    {formatPhone(lead.contact.phone)}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {lead.conversationId ? (
                <Link
                  href={`/inbox?contact=${lead.contact.id}`}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-brand px-3 py-2 text-sm font-semibold text-brand-fg hover:bg-brand-hover"
                >
                  <MessageSquareText className="h-4 w-4 shrink-0" />
                  Abrir conversa
                </Link>
              ) : (
                <p className="w-full text-xs text-text-3">
                  Ainda não há conversa com este contato.
                </p>
              )}

              <button
                type="button"
                onClick={() => setOpeningProfile(true)}
                className={cn(
                  "inline-flex items-center justify-center gap-1.5 rounded-full border border-border bg-background/85 px-3 py-2 text-xs font-medium text-text-2 transition-colors hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  !lead.conversationId && "w-full"
                )}
              >
                <ContactRound size={14} aria-hidden />
                Cadastro completo
              </button>
            </div>
          </section>

          {/* Barra de 3 abas */}
          <div role="tablist" aria-label="Seções da negociação" className={panel.tabs}>
            {DRAWER_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={panel.tab}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Aba Atendimento */}
          {activeTab === "atendimento" && (
            <>
              <section>
                <p className="kicker mb-2">Etapa</p>
                <div className="flex flex-wrap gap-1.5">
                  {stages.map((s) => {
                    const actual = s.id === lead.stageId;
                    return (
                      <button
                        key={s.id}
                        type="button"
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

              {destinations.length > 0 && (
                <form
                  className="space-y-2"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const stageId = new FormData(e.currentTarget).get("to");
                    const res = await fetch("/api/pipeline/leads/" + lead.id, {
                      method: "PATCH",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ stageId, transfer: true }),
                    }).catch(() => null);
                    if (res?.ok) await onChanged();
                    else window.alert("Não foi possível transferir a oferta.");
                  }}
                >
                  <label className="block text-xs">
                    Transferir para outro funil
                    <select
                      required
                      defaultValue=""
                      name="to"
                      className="mt-1 block w-full rounded-md border bg-background p-2 text-sm"
                    >
                      <option value="">Escolher etapa</option>
                      {destinations.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Button size="sm" variant="outline">
                    Transferir oferta
                  </Button>
                </form>
              )}

              <NextAction
                key={lead.id + ":" + lead.nextVersion}
                lead={lead}
                team={team}
                onChanged={onChanged}
              />

              <div className={panel.offerActions}>
                <CreateLinkedTask
                  className={panel.offerAction}
                  kind="lead"
                  id={lead.id}
                  title={"Acompanhar negociação com " + lead.contact.name}
                />
                <ProspectContactLinks className={panel.offerAction} contactId={contactId} />
              </div>

              {anuncio && (
                <div className={panel.block}>
                  <AnuncioOrigen anuncio={anuncio} />
                </div>
              )}

              <LeadActivity key={lead.id} id={lead.id} version={lead.nextVersion} stage={lead.stageId} />
            </>
          )}

          {/* Aba Comercial */}
          {activeTab === "comercial" && (
            <>
              <section>
                <p className="kicker mb-2">Valor ({moneda})</p>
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
                    type="button"
                    onClick={() => setEditandoMonto(true)}
                    aria-label="Editar valor"
                    className={panel.amount}
                  >
                    <span
                      className={
                        lead.amountCents === null
                          ? "text-sm"
                          : "text-xl font-semibold tabular-nums text-foreground"
                      }
                    >
                      {lead.amountCents === null
                        ? "Sem valor · adicionar"
                        : formatMoneyCents(lead.amountCents, moneda)}
                    </span>
                    <Pencil size={14} aria-hidden />
                  </button>
                )}
              </section>

              <section>
                <p className="kicker mb-2">Prioridade</p>
                <PriorityPicker value={lead.priority} onChange={onPriority} />
              </section>

              <SalesTools
                key={lead.id + lead.stageId}
                suggestFollow={/proposta/i.test(
                  stages.find((s) => s.id === lead.stageId)?.name ?? ""
                )}
                lead={lead.id}
                stage={lead.stageId}
                conversation={lead.conversationId}
                amount={lead.currency === "BRL" ? lead.amountCents : null}
              />

              <div className={panel.offerActions}>
                <ConversationProposals
                  contactId={contactId}
                  context={
                    lead.conversationId
                      ? {
                          lead: lead.id,
                          stage: lead.stageId,
                          conversation: lead.conversationId,
                        }
                      : undefined
                  }
                />
                <BillingLink className={panel.offerAction} leadId={lead.id} />
                <FencePanel inConversation key={contactId} id={contactId} name={lead.contact.name} />
              </div>
            </>
          )}

          {/* Aba Ficha e Notas */}
          {activeTab === "ficha" && (
            <>
              <FichaPanel ficha={ficha} onSave={guardarFicha} />

              <section>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="kicker">Observações do contato</p>
                  {savingNotes ? (
                    <span className="text-[11px] text-text-3" role="status">
                      Salvando…
                    </span>
                  ) : notesStatus === "saved" && !notesDirty ? (
                    <span className="text-[11px] text-text-3" role="status">
                      Salvo automaticamente
                    </span>
                  ) : null}
                </div>
                <Textarea
                  rows={4}
                  placeholder="Dados do cliente, como endereço e forma de pagamento preferida."
                  value={notes}
                  disabled={!notesLoaded}
                  onChange={(e) => {
                    setNotes(e.target.value);
                    if (notesStatus !== "idle") setNotesStatus("idle");
                  }}
                  onBlur={() => {
                    if (notesDirty) void guardarNotas(notes);
                  }}
                />
                {notesStatus === "error" && (
                  <p role="alert" className="mt-2 text-xs text-danger-text">
                    Não foi possível salvar as observações. Tente salvar novamente.
                  </p>
                )}
                {notesDirty && (
                  <div className="mt-2 flex justify-end">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={savingNotes || !notesLoaded}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => void guardarNotas(notes)}
                    >
                      {savingNotes ? "Salvando…" : "Salvar"}
                    </Button>
                  </div>
                )}
              </section>

              <div className="px-1 py-2">
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-danger-text"
                  onClick={() => {
                    setRemovalError("");
                    removalDialog.current?.showModal();
                  }}
                >
                  <Trash2 size={15} aria-hidden /> Remover do funil
                </Button>
              </div>
            </>
          )}
        </div>

        {openingProfile && (
          <ProfileDialog
            contact={{
              id: contactId,
              name: lead.contact.name,
              phone: lead.contact.phone,
              notes,
              aiPaused,
            }}
            onClose={() => setOpeningProfile(false)}
            onSaved={() => {
              setOpeningProfile(false);
              void cargarFicha(true);
              void onChanged();
            }}
          />
        )}

        <dialog
          ref={removalDialog}
          aria-labelledby="remove-lead-title"
          aria-describedby="remove-lead-description"
          onCancel={(event) => {
            if (removing) event.preventDefault();
          }}
          className="m-auto w-[min(25rem,calc(100%-2rem))] rounded-2xl border bg-popover p-5 text-foreground shadow-pop backdrop:bg-overlay"
        >
          <h3 id="remove-lead-title" className="text-lg font-bold">
            Remover do funil?
          </h3>
          <p id="remove-lead-description" className="mt-2 text-sm leading-relaxed text-text-2">
            A negociação de <strong>{lead.contact.name}</strong> será removida do pipeline. A
            próxima ação será encerrada. O contato, as conversas, o histórico e as cobranças
            continuam disponíveis.
          </p>
          {removalError && (
            <p role="alert" className="mt-3 text-sm text-danger-text">
              {removalError}
            </p>
          )}
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={removing}
              onClick={() => removalDialog.current?.close()}
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={removing}
              onClick={() => void removeLead()}
            >
              {removing ? "Removendo…" : "Confirmar remoção"}
            </Button>
          </div>
        </dialog>
      </aside>
    </>
  );
}
