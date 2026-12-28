"use client";
import { NewDealDialog } from "./new-deal";
import { servicePath } from "@/lib/client-services";
import { dealSummary } from "@/lib/pipeline-deals";
import { Calculator, Plus } from "lucide-react";
import {JourneyButton} from "@/components/marketing/journey-button";
import { AcquisitionBadge } from "@/components/acquisition-badge";
import { RecordLabels } from "@/components/record-labels";
import { ContactLabels } from "@/components/contact-labels";
import {LeadFields} from "@/components/settings/record-fields"

import { StageBadge, stageTint } from "@/components/pipeline/stage-badge";
import { ConversationFollowup } from "@/components/followup/workspace";
import { CreateLinkedTask } from "@/components/tasks/create-linked-task";
import { ProspectContactLinks } from "@/components/prospecting/contact-links";
import { ResearchButton } from "@/components/prospecting/research-dialog";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { ProfileDialog } from "@/components/contacts/profile-dialog";
import { ConversationProposals } from "@/components/proposals/conversation-proposals";
import { FencePanel } from "@/components/clientfence/panel";
import { SalesTools } from "./sales-tools";
import { BillingLink } from "@/components/asaas/billing-link";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import panel from "@/components/customer-panel.module.css";
import styles from "./lead-drawer.module.css";
import {
  ArrowLeftRight,
  BriefcaseBusiness,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  ContactRound,
  Flag,
  History,
  Layers3,
  MessageSquareText,
  NotebookPen,
  Pencil,
  Route,
  Trash2,
  Wallet,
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
import { useMentionNote } from "@/components/mentions/use-note-focus";
import { LeadAiSuggestion } from "./lead-ai-suggestion";
import { LeadActivity } from "./lead-activity";
import { ScheduledNotes } from "@/components/inbox/scheduled-notes";
import { ChatAgenda } from "@/components/inbox/chat-agenda";
import { NextAction } from "./next-action";
import type { TeamDirectory } from "@/lib/work-queue";
import { PriorityPicker } from "./priority-picker";
import type { BoardLead } from "./pipeline-client";

type DrawerTab = "atendimento" | "comercial" | "ficha";

const DRAWER_TABS = [
  { id: "atendimento", label: "Atendimento", icon: Route },
  { id: "comercial", label: "Comercial", icon: Wallet },
  { id: "ficha", label: "Ficha e Notas", icon: NotebookPen },
] as const;

export type LeadDrawerProps = {
  canDeal: boolean;
  allStages: StageDto[];
  related: BoardLead[];
  onOpenDeal: (id: string) => void;
  onShowClient: () => void;
  legal?: boolean;
  destinations: { id: string; name: string }[];
  team: TeamDirectory;
  funnelName: string;
  onChanged: () => Promise<void>;
  lead: BoardLead;
  stages: StageDto[];
  /** Moneda del negocio, para el lead que aún no tiene la suya. */
  currency: string;
  now: number;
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
  canDeal, related, allStages, onOpenDeal, onShowClient,
  legal,
  team,
  funnelName,
  onChanged,
  lead,
  destinations,
  stages,
  currency,
  now,
  onClose,
  onRemoved,
  onMoveStage,
  onAmount,
  onPriority,
}: LeadDrawerProps) {
  const [dealDialog, setDealDialog] = useState<"new" | "edit" | "simulate" | null>(null);
  const tabsId = useId();
  const focusedNote=useMentionNote();
  const [tab,setTab] = useState<{note:string;value:DrawerTab}>();
  const activeTab = tab?.note === focusedNote ? tab.value : focusedNote ? "ficha" : lead.dealTitle ? "comercial" : "atendimento";
  const setActiveTab = (value:DrawerTab) => setTab({note:focusedNote,value});
  const [openingProfile, setOpeningProfile] = useState(false);
  const [transferring, setTransferring] = useState(false);
  const [transferError, setTransferError] = useState("");
  const historyRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const stage = stages.find(item => item.id === lead.stageId);
  const actionLate = !!lead.nextDue && Date.parse(lead.nextDue) < now;

  useEffect(() => {
    const previouslyFocused = document.activeElement;
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      if (previouslyFocused instanceof HTMLElement && previouslyFocused.isConnected)
        previouslyFocused.focus({ preventScroll: true });
    };
  }, []);

  function openHistory() {
    setActiveTab("ficha");
    requestAnimationFrame(() => historyRef.current?.focus());
  }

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

  const [showRemoval, setShowRemoval] = useState(false);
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
        throw new Error(data?.error?.message || "Não foi possível remover a negociação do funil de vendas.");
      }
      setShowRemoval(false);
      onRemoved(lead.id);
    } catch (error) {
      setRemovalError(
        error instanceof TypeError
          ? "Falha de conexão. Tente novamente."
          : error instanceof Error
            ? error.message
            : "Não foi possível remover a negociação do funil de vendas."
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
      if (showRemoval || openingProfile) return;
      if (document.querySelector('dialog[open], [role="dialog"]:not([data-lead-drawer])')) return;
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, openingProfile, showRemoval]);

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

      {(dealDialog === "edit" || dealDialog === "new") && <NewDealDialog
        contact={lead.contact}
        editing={dealDialog === "edit" ? lead : undefined}
        initialStageId={stages.find(item => item.kind === "open")?.id}
        onClose={() => setDealDialog(null)}
        onSaved={id => {
          setDealDialog(null);
          if (id !== lead.id) onOpenDeal(id);
          void onChanged();
        }}
      />}
      {dealDialog === "simulate" && <SalePreview currency={currency} stages={allStages} deals={related} current={lead}
        onClose={() => setDealDialog(null)} />}
      <aside
        data-lead-drawer=""
        role="dialog"
        aria-modal="true"
        aria-label={`Negociação ${lead.dealTitle ?? ""} de ${lead.contact.name}`}
        className={styles.drawer}
      >
        <header className={cn(panel.header, "crm-brand-band crm-light-heading")}>
          <h3 className={panel.heading}>
            <span className={cn(panel.headingIcon, "crm-band-icon")}>
              <BriefcaseBusiness size={17} aria-hidden />
            </span>
            Negociação #{lead.id.slice(-6).toUpperCase()}
          </h3>
          <button
            ref={closeRef}
            onClick={onClose}
            aria-label="Fechar painel da negociação"
            className={cn(panel.close, "crm-band-button")}
          >
            <X className="h-4 w-4" strokeWidth={1.7} />
          </button>
        </header>

        <div className={cn(panel.body, styles.body)}>
          {/* Topo sempre visível: identidade + ações rápidas */}
          <section className={cn(panel.identity, styles.identity)}>
            <div className={styles.dealTitle}>
              <div>
                <h4>{lead.dealTitle || "Negociação principal"}</h4>
                {lead.serviceName && lead.serviceName !== lead.dealTitle && <span>{lead.serviceName}</span>}
              </div>
              {canDeal && <Button variant="outline" type="button" size="sm" onClick={() => setDealDialog("edit")} aria-label="Editar negociação">
                <Pencil size={14} aria-hidden />Editar
              </Button>}
            </div>
            <div className="flex items-center gap-3">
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

            <dl className={styles.summary}>
              <div>
                <dt>Etapa</dt>
                <dd>{stage ? <StageBadge name={stage.name} color={stage.color} /> : "—"}</dd>
                <span title={funnelName}>{funnelName}</span>
              </div>
              <div>
                <dt>{lead.dealCycle === "monthly" ? "Valor mensal" : "Valor pontual"}</dt>
                <dd>{lead.amountCents === null ? "Sem valor" : formatMoneyCents(lead.amountCents, moneda)}</dd>
                <span>{lead.owner?.name || "Sem responsável"}</span>
              </div>
            </dl>

            <div className={styles.dealLinks}>
              {lead.canSeeServices && <Link href={servicePath(contactId, lead.id)}>
                <Layers3 size={15} aria-hidden />Ficha de serviços
              </Link>}
              {canDeal && <button type="button" onClick={() => setDealDialog("new")}>
                <Plus size={15} aria-hidden />Nova negociação
              </button>}
              {stage?.kind === "open" && <button type="button" onClick={() => setDealDialog("simulate")}>
                <Calculator size={15} aria-hidden />Simular venda
              </button>}
            </div>
            {related.length > 1 && <details className={styles.related}>
              <summary>Outras negociações deste cliente · {related.length - 1}</summary>
              {related.filter(item => item.id !== lead.id).map(item => (
                <button type="button" key={item.id} onClick={() => onOpenDeal(item.id)}>
                  <span>{item.dealTitle || "Negociação principal"}
                    <small>{allStages.find(entry => entry.id === item.stageId)?.name} · #{item.id.slice(-6).toUpperCase()}</small>
                  </span>
                  <span>{formatMoneyCents(item.amountCents, item.currency ?? currency) ?? "Sem valor"}
                    {item.amountCents !== null && item.dealCycle === "monthly" && "/mês"}
                  </span>
                  <ChevronRight size={15} aria-hidden />
                </button>
              ))}
              <button type="button" onClick={onShowClient}>Filtrar por cliente neste funil</button>
            </details>}
            <RecordLabels kind="lead" key={"lead-"+lead.id} id={lead.id} />
            <ContactLabels key={contactId} id={contactId} />
            <div className={styles.identityActions}>
              {legal && <Link href={"/advocacia?guia=triagem&negociacao="+encodeURIComponent(lead.id)} className={styles.identityButton}>Abrir triagem jurídica</Link>}
              {lead.conversationId ? (
                <Link
                  href={`/inbox?contact=${lead.contact.id}`}
                  className={cn(styles.identityButton, styles.chatButton)}
                >
                  <MessageSquareText className="h-4 w-4 shrink-0" />
                  Abrir conversa
                </Link>
              ) : (
                <p className="w-full text-xs text-text-3">
                  É preciso ter uma conversa com este contato para agendar mensagens e reuniões aqui.
                </p>
              )}

              <button
                type="button"
                onClick={() => setOpeningProfile(true)}
                className={styles.identityButton}
              >
                <ContactRound size={14} aria-hidden />
                Ver cadastro
              </button>
              {lead.conversationId && lead.canSchedule && (["message", "meet"] as const).map(mode => (
                <ChatAgenda
                  key={lead.conversationId + mode}
                  shortcut={{ mode, className: styles.identityButton }}
                  target={{ conversationId: lead.conversationId! }}
                  name={lead.contact.name}
                  allowAudio={lead.allowAudio}
                  uazapi={lead.uazapi}
                  whatsapp={lead.contact.channel === "whatsapp"}
                  onSent={() => void onChanged()}
                />
              ))}
            </div>
          </section>

          <div
            role="tablist"
            aria-label="Seções da negociação"
            className={cn(panel.tabs, styles.tabs)}
            onKeyDown={(event) => {
              const index = DRAWER_TABS.findIndex((tab) => tab.id === activeTab);
              let next: number;
              switch (event.key) {
                case "ArrowRight": next = (index + 1) % DRAWER_TABS.length; break;
                case "ArrowLeft": next = (index + DRAWER_TABS.length - 1) % DRAWER_TABS.length; break;
                case "Home": next = 0; break;
                case "End": next = DRAWER_TABS.length - 1; break;
                default: return;
              }
              event.preventDefault();
              const tab = DRAWER_TABS[next]!;
              setActiveTab(tab.id);
              document.getElementById(tabsId + "-" + tab.id)?.focus();
            }}
          >
            {DRAWER_TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                id={tabsId + "-" + id}
                type="button"
                role="tab"
                aria-controls={tabsId + "-painel"}
                aria-selected={activeTab === id}
                tabIndex={activeTab === id ? 0 : -1}
                onClick={() => setActiveTab(id)}
                className={panel.tab}
              >
                <Icon size={15} aria-hidden />
                {label}
              </button>
            ))}
          </div>

          <div
            role="tabpanel"
            id={tabsId + "-painel"}
            aria-labelledby={tabsId + "-" + activeTab}
            className={cn(panel.body, styles.tabContent)}
          >
            {/* Aba Atendimento */}
            {activeTab === "atendimento" && (
              <>
                {lead.conversationId && lead.canSchedule && (
                  <ScheduledNotes query={"conversationId=" + encodeURIComponent(lead.conversationId)} />
                )}
                <details className={styles.nextAction} data-late={actionLate}>
                  <summary className={styles.disclosure}>
                    <span className={styles.icon}><CalendarClock size={17} aria-hidden /></span>
                    <span className={styles.actionLabel}>
                      <strong>Próximas ações{lead.nextAction ? " · " + (1 + (lead.additionalActions?.length ?? 0)) : ""}</strong>
                      <span>{lead.nextAction || "Definir próxima ação"}</span>
                      {(lead.nextDue || lead.nextOwnerName) && (
                        <span className={styles.actionMeta}>
                          {actionLate && <b>Atrasada</b>}
                          {lead.nextDue && <time dateTime={lead.nextDue}>{new Date(lead.nextDue).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</time>}
                          {lead.nextOwnerName && <span>{lead.nextOwnerName}</span>}
                        </span>
                      )}
                    </span>
                    <ChevronDown size={16} aria-hidden />
                  </summary>
                  <NextAction key={lead.id + ":" + lead.nextVersion} lead={lead} team={team} onChanged={onChanged} />
                </details>
                <LeadAiSuggestion key={lead.id+":"+lead.stageId} id={lead.id} onChanged={onChanged} />
                <section>
                  <div className={styles.cardHeading}>
                    <span className={styles.icon}><Layers3 size={17} aria-hidden /></span>
                    <div><h4>Etapa do funil de vendas</h4><p>{funnelName}</p></div>
                  </div>
                  <div className={styles.stages} role="group" aria-label="Etapas do funil de vendas">
                    {stages.map((stage) => {
                      const selected = stage.id === lead.stageId;
                      return (
                        <button key={stage.id} type="button" aria-pressed={selected} style={stageTint(stage.color)}
                          aria-label={selected ? `Etapa atual: ${stage.name}` : `Mover para ${stage.name}`}
                          onClick={() => { if (!selected) onMoveStage(stage.id); }}>
                          {selected && <Check size={14} aria-hidden />}
                          {stage.name}
                        </button>
                      );
                    })}
                  </div>
                  {destinations.length > 0 && (
                    <details className={styles.transfer}>
                      <summary className={styles.disclosure}>
                        <ArrowLeftRight size={16} aria-hidden />
                        Transferir para outro funil de vendas
                        <ChevronDown size={15} aria-hidden />
                      </summary>
                      <form className={styles.transferForm} onSubmit={async (event) => {
                        event.preventDefault();
                        const stageId = new FormData(event.currentTarget).get("to");
                        if (!stageId || transferring) return;
                        setTransferring(true);
                        setTransferError("");
                        try {
                          const res = await fetch("/api/pipeline/leads/" + lead.id, {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ stageId, transfer: true }),
                          });
                          if (!res.ok) throw new Error();
                          await onChanged();
                        } catch {
                          setTransferError("Não foi possível transferir a negociação.");
                        } finally {
                          setTransferring(false);
                        }
                      }}>
                        <label>
                          Funil de vendas e etapa de destino
                          <select required defaultValue="" name="to" disabled={transferring}>
                            <option value="">Escolher etapa</option>
                            {destinations.map((stage) => <option key={stage.id} value={stage.id}>{stage.name}</option>)}
                          </select>
                        </label>
                        {transferError && <p role="alert" className="text-sm text-danger-text">{transferError}</p>}
                        <Button size="sm" variant="outline" disabled={transferring}>
                          {transferring ? "Transferindo…" : "Transferir negociação"}
                        </Button>
                      </form>
                    </details>
                  )}
                </section>



                <section>
                  <div className={styles.cardHeading}>
                    <span className={styles.icon}><BriefcaseBusiness size={17} aria-hidden /></span>
                    <h4>Acompanhamento</h4>
                  </div>
                  <div className={cn(panel.offerActions, panel.alignedActions)}>
                    <CreateLinkedTask className={panel.offerAction} kind="lead" id={lead.id} title={(lead.dealTitle ? "Acompanhar " + lead.dealTitle + " · " : "Acompanhar negociação com ") + lead.contact.name} />
                    <ProspectContactLinks className={panel.offerAction} contactId={contactId} />
                    <ResearchButton className={panel.offerAction} leadId={lead.id} name={lead.contact.name} />
                    <button type="button" className={cn(panel.offerAction, styles.historyShortcut)} onClick={openHistory}>
                      <History aria-hidden /> Histórico da negociação <ChevronRight aria-hidden />
                    </button>
                  </div>
                </section>

                {lead.acquisition && <div className="grid justify-items-start gap-1">
                  <AcquisitionBadge origin={lead.acquisition}/>
                  <p className="text-xs text-muted-foreground">{lead.acquisition.evidence}</p>
                </div>}
                {lead.canReviewJourney && <JourneyButton contact={contactId}/>}
                {anuncio && (
                  <div className={panel.block}>
                    {lead.isPrimary === false && <p className="mb-1 text-xs text-text-2">Origem do cadastro do cliente</p>}
                    <AnuncioOrigen anuncio={anuncio} />
                  </div>
                )}

              </>
            )}

            {/* Aba Comercial */}
            {activeTab === "comercial" && (
              <>
                <section className={styles.valueCard}>
                  <div className={styles.cardHeading}>
                    <span className={styles.icon}><Wallet size={17} aria-hidden /></span>
                    <div><h4>Valor da negociação</h4><p>{moneda}</p></div>
                  </div>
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
                  <div className={styles.cardHeading}>
                    <span className={styles.icon}><Flag size={17} aria-hidden /></span>
                    <h4>Prioridade</h4>
                  </div>
                  <PriorityPicker value={lead.priority} onChange={onPriority} />
                </section>

                <section>
                  <div className={cn(styles.cardHeading, "flex-wrap")}>
                    <span className={styles.icon}><CalendarClock size={17} aria-hidden /></span>
                    <h4 className="flex-1">Acompanhamento</h4>
                    {lead.conversationId && <ConversationFollowup key={lead.conversationId} conversation={lead.conversationId} />}
                  </div>
                  <div className="border-t pt-3">
                    <SalesTools
                      key={lead.id + lead.stageId}
                      suggestFollow={/proposta/i.test(
                        stages.find((s) => s.id === lead.stageId)?.name ?? ""
                      )}
                      lead={lead.id}
                      stage={lead.stageId}
                      conversation={lead.conversationId}
                      whatsapp={lead.contact.channel === "whatsapp"}
                      amount={lead.currency === "BRL" ? lead.amountCents : null}
                    />
                  </div>
                </section>

                <section>
                  <div className={styles.cardHeading}>
                    <span className={styles.icon}><BriefcaseBusiness size={17} aria-hidden /></span>
                    <h4>Propostas e faturamento</h4>
                  </div>
                  <div className={cn(panel.offerActions, panel.alignedActions)}>
                    <ConversationProposals
                      leadId={lead.id}
                      contactId={contactId}
                      context={
                        lead.conversationId
                          ? {
                              lead: lead.id,
                              stage: lead.stageId,
                              conversation: lead.conversationId,
                              whatsapp: lead.contact.channel === "whatsapp",
                            }
                          : undefined
                      }
                    />
                    <BillingLink className={panel.offerAction} leadId={lead.id} />
                    <FencePanel inConversation key={contactId} id={contactId} name={lead.contact.name} />
                  </div>
                </section>
              </>
            )}

            {/* Aba Ficha e Notas */}
            {activeTab === "ficha" && (
              <>
                <div ref={historyRef} tabIndex={-1} className={styles.historyAnchor}>
                  <LeadActivity key={lead.id} id={lead.id} version={lead.nextVersion} stage={lead.stageId} />
                </div>

                <FichaPanel ficha={ficha} onSave={guardarFicha} />
                <LeadFields key={lead.id} id={lead.id}/>

                <section>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <label htmlFor={tabsId + "-notes"} className="kicker">Observações do contato</label>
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
                    id={tabsId + "-notes"}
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
              </>
            )}

            <div className="px-1 py-2">
              <Button
                size="sm"
                variant="ghost"
                className="text-danger-text"
                onClick={() => {
                  setRemovalError("");
                  setShowRemoval(true);
                }}
              >
                <Trash2 size={15} aria-hidden /> Remover do funil de vendas
              </Button>
            </div>
          </div>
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

        {showRemoval && (
          <CrmDialog confirmation="danger"
            title="Remover do funil de vendas?"
            description={[lead.dealTitle, lead.contact.name].filter(Boolean).join(" · ")}
            icon={Trash2}
            busy={removing}
            onClose={() => setShowRemoval(false)}
            footer={
              <>
                <Button size="sm" variant="outline" disabled={removing} onClick={() => setShowRemoval(false)}>
                  Cancelar
                </Button>
                <Button size="sm" variant="destructive" disabled={removing} onClick={() => void removeLead()}>
                  {removing ? "Removendo…" : "Confirmar remoção"}
                </Button>
              </>
            }
          >
            <p className="text-sm leading-relaxed text-text-2">
              Apenas esta negociação sairá do funil de vendas e suas ações pendentes serão encerradas.
              O contato, as conversas, o histórico e as cobranças continuam disponíveis.
            </p>
            {removalError && <p role="alert" className="mt-3 text-sm text-danger-text">{removalError}</p>}
          </CrmDialog>
        )}
      </aside>
    </>
  );
}


function SalePreview({ currency, stages, deals, current, onClose }: {
  currency: string; stages: StageDto[]; deals: BoardLead[]; current: BoardLead; onClose: () => void;
}) {
  const before = dealSummary(deals, stages, currency);
  const after = dealSummary(deals, stages, currency, current.id);
  const money = (cents: number) => formatMoneyCents(cents, currency);
  const lines = [
    ["Negociações em aberto", before.open, after.open],
    ["Negociações ganhas", before.won, after.won],
    ["Pontual em aberto", money(before.onceOpen), money(after.onceOpen)],
    ["Vendas pontuais", money(before.onceWon), money(after.onceWon)],
    ["Potencial mensal", money(before.monthlyOpen), money(after.monthlyOpen)],
    ["Mensal contratado", money(before.monthlyWon), money(after.monthlyWon)],
  ] as const;
  return <CrmDialog title="Simular venda" description={current.contact.name} icon={Calculator} onClose={onClose}
    footer={<Button type="button" onClick={onClose}>Fechar simulação</Button>}>
    <div className={styles.simulation}>
      <h3>{current.dealTitle || "Negociação principal"}</h3>
      <p>Veja o que muda para este cliente se a negociação for ganha. A simulação considera todos os funis visíveis.</p>
      <table>
        <thead><tr><th scope="col">Indicador</th><th scope="col">Hoje</th><th scope="col">Após a venda</th></tr></thead>
        <tbody>{lines.map(([label, now, next]) =>
          <tr key={label}><th scope="row">{label}</th><td>{now}</td><td data-change={next !== now}>{next}</td></tr>)}</tbody>
      </table>
      {(before.otherCurrency > 0 || before.unpriced > 0) &&
        <p>Valores em outra moeda e negociações sem preço ficam fora dos totais financeiros.</p>}
      <p>Nenhum cartão será movido. A simulação não cria cobranças, contratos ou mensagens.</p>
    </div>
  </CrmDialog>;
}
