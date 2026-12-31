"use client";
import { DetailsHeader, ConversationLabels, ConversationActions } from "./conversation-details";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { NewDealButton } from "@/components/pipeline/new-deal";
import { LeadActivity } from "@/components/pipeline/lead-activity";
import { CHANNEL_LABEL } from "@/lib/channels";
import { callCenterEnabled } from "@/lib/call-availability";
import { PortalAccess } from "./portal-access";
import { CallHistory } from "./agent-calls";
import { ContactMemory } from "@/components/agent/contact-memory";
import { useTeamTurn, TurnPanel } from "@/components/agent/inbox-turn";
import { modes } from "@/lib/agent-team";
import { useReloj } from "@/components/esperando/estado";
import {
  esperaInicio,
  estaEsperando,
  minutosDeEspera,
  minutosCompactos,
  textoMinutos,
} from "@/lib/esperando";
import { slaLabels, slaStatus } from "@/lib/sla";
import { BusinessRecordPanel } from "./business-record-panel";
import { ProspectContactLinks } from "@/components/prospecting/contact-links";
import { salesAction, Snooze } from "@/components/pipeline/sales-tools";
import { ConversationPipeline } from "./conversation-pipeline";
import { FencePanel } from "@/components/clientfence/panel";
import { ArchiveAction } from "./archive-action";
import { ContactConsent } from "../campaigns/consent-review";
import { RegistrationDetails } from "./registration-details";
import { ConversationProposals } from "@/components/proposals/conversation-proposals";
import { useProposalsEnabled } from "@/components/proposals/module-context";
import { ConversationBilling } from "@/components/asaas/conversation-billing";
import { ConversationFollowup } from "@/components/followup/workspace";
import { ConversationNextAction } from "./conversation-next-action";
import { ConversationMeeting } from "./conversation-meeting";
import { ProfileDialog } from "@/components/contacts/profile-dialog";
import { PriorityBadge, PriorityPicker } from "@/components/pipeline/priority-picker";
import { CreateLinkedTask } from "@/components/tasks/create-linked-task";

import { HANDOFF_LABELS } from "@/lib/eventos-hilo";
import { formatMoneyCents, parseMoneyToCents } from "@/lib/money";
import { useCallback, useEffect, useState, useRef, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Layers,
  Flag,
  History,
  Radio,
  UserRoundCheck,
  Megaphone,
  Scale,
  Cable,
  CalendarClock,
  ChevronDown,
  Clock,
  Inbox,
  Headset,
  NotebookPen,
  Pause,
  StickyNote,
  Workflow,
  Pencil,
  Power,
  RotateCcw,
  Bot,
  X,
} from "lucide-react";
import {
  externalAnswerLabel,
  externalAnswering,
  externalDown,
  type BrainStatusDto,
} from "@/lib/brain-status";
import type { AnuncioDto, ConversationDto, PriorityValue, StageDto } from "@/lib/types";
import { MarketingOrigin } from "@/components/marketing-origin";
import { AnuncioOrigen } from "@/components/anuncio-origen";
import panel from "@/components/customer-panel.module.css";
import { ConversationContactIdentity } from "./conversation-contact-identity";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ChatAgenda } from "./chat-agenda";
import styles from "./contact-panel.module.css";
import { DeleteConversationDialog } from "./delete-conversation-dialog";

type DuracionPausa = "1h" | "manana" | "indefinida";
/** 076 — Las tres duraciones de la pausa manual. */
const OPCIONES_PAUSA = [
  { valor: "1h", etiqueta: "1 hora", Icon: Clock },
  { valor: "manana", etiqueta: "Até amanhã", Icon: CalendarClock },
  { valor: "indefinida", etiqueta: "Até reativar manualmente", Icon: Pause },
] as const satisfies ReadonlyArray<{ valor: DuracionPausa; etiqueta: string; Icon: typeof Clock }>;

/** «En pausa hasta las 15:30», «… hasta mañana, 09:00» o «En pausa». */
function textoPausaHasta(iso: string | null): string {
  if (!iso) return "Pausada até reativar";
  const fin = new Date(iso);
  if (fin.getTime() <= Date.now()) return "Pausada · volta quando o cliente escrever";
  const hora = fin.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", hour12: false });
  const mismoDia = fin.toDateString() === new Date().toDateString();
  return mismoDia ? `Pausada até ${hora}` : `Pausada até amanhã, ${hora}`;
}

export function ContactPanel({
  requestedDeal,
  onDealContext,
  conversation,
  assignment,
  visibility,
  agenda,
  showMeeting,
  customerPortal,
  feedback,
  legal,
  purchases,
  commercialRequest,
  canBill,
  canViewProposals,
  showBusinessRecords,
  onAgendaSent,
  onInvoiceDraft,
  refreshKey = 0,
  registrationRev = 0,
  onPatchConversation,
  onDeleteConversation,
  onArchiveChange,
  onResumed,
  onClose,
}: {
  requestedDeal?: string | null;
  onDealContext?: (value:{conversation:string;id:string;title:string}|null)=>void;
  conversation: ConversationDto;
  assignment?: ReactNode;
  visibility?: ReactNode;
  agenda?: boolean;
  showMeeting?: boolean;
  customerPortal?: boolean;
  feedback?: boolean;
  legal?: boolean;
  purchases?: ReactNode;
  commercialRequest?: { id: string; action: "billing" | "proposal"; nonce: number };
  canBill?: boolean;
  canViewProposals?: boolean;
  showBusinessRecords?: boolean;
  onAgendaSent: () => void;
  /** Aumenta con cada evento SSE relevante: dispara un refetch en vivo. */
  onInvoiceDraft?: (text: string) => void;
  refreshKey?: number;
  registrationRev?: number;
  onPatchConversation: (patch: {
    aiEnabled?: boolean;
    reactivate?: boolean;
    /** 076 — Cuánto dura la pausa al apagar la IA. */
    pauseFor?: DuracionPausa;
  }) => Promise<void>;
  /** 026 — Ausente = quien mira no puede eliminar: no se le ofrece. */
  onArchiveChange: () => void;
  onResumed: () => void;
  onDeleteConversation?: (alsoContact: boolean) => Promise<string | null>;
  onClose: () => void;
}) {
  const [portalRevision, refreshPortal] = useState(0);
  const [history, setHistory] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState(requestedDeal ? "Comercial" : "Atendimento");
  const now = useReloj();
  const since = esperaInicio(conversation);
  const waiting = since && estaEsperando(conversation, now);
  const sla = conversation.sla && slaStatus(conversation.sla, now);
  const [openingProfile, setOpeningProfile] = useState<"edit" | "received" | false>(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [resuming, setResuming] = useState(false);
  const [resumeError, setResumeError] = useState("");
  // 076 — Al apagar la IA se pregunta por cuánto tiempo.
  const [eligiendoPausa, setEligiendoPausa] = useState(false);

  const [notes, setNotes] = useState("");
  const [savedNotes, setSavedNotes] = useState("");
  const [notesStatus, setNotesStatus] = useState<"idle" | "saved" | "error">("idle");
  const [notesLoaded, setNotesLoaded] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);

  const [stages, setStages] = useState<StageDto[]>([]);
  const [funnels, setFunnels] = useState<{ id: string; name: string }[]>([]);
  const [currentStageId, setCurrentStageId] = useState<string | null>(null);
  const [leadId, setLeadId] = useState<string | null>(null);
  const [leadAmountCents, setLeadAmountCents] = useState<number | null>(null);
  const [leadCurrency, setLeadCurrency] = useState<string | null>(null);
  const [leadPriority, setLeadPriority] = useState<PriorityValue | null>(null);
  const [monto, setMonto] = useState("");
  const [editandoMonto, setEditandoMonto] = useState(false);

  // 018: de qué anuncio llegó; null si escribió por su cuenta.
  const [anuncio, setAnuncio] = useState<AnuncioDto | null>(null);
  // Quién responde: el agente conectado (036: el CRM no trae uno), conectado
  // pero apagado, o nadie (bandeja manual). Sin esto, el toggle diría
  // «Respondiendo» cuando no contesta nadie.
  const [brain, setBrain] = useState<BrainStatusDto | null>(null);

  const contactId = conversation.contact.id;
  const [deals, setDeals] = useState<{id:string;title:string;stage:string}[] | null>(null);
  const [canCreateDeal,setCanCreateDeal] = useState(false);
  const initialChoice = useRef(requestedDeal ?? "");
  useEffect(()=>{
    if (!deals) return;
    const current = deals.find(d=>d.id===leadId);
    onDealContext?.(current ? {conversation:conversation.id,id:current.id,title:current.title} : null);
  }, [conversation.id,deals,leadId,onDealContext]);
  const dealChoice = useRef("");
  const dealLoad = useRef(0);
  const proposalsEnabled = useProposalsEnabled() && canViewProposals;
  const billingEnabled = canBill && conversation.channel === "whatsapp" && !conversation.group;
  const selectedDeal = deals && leadId ? leadId : undefined;
  const choosingDeal = !!deals?.length && !selectedDeal;
  const dealPicker = useRef<HTMLSelectElement>(null);
  const [handledShortcut, setHandledShortcut] = useState<number>();
  const shortcut = commercialRequest?.id === conversation.id &&
    commercialRequest.nonce !== handledShortcut &&
    (commercialRequest.action === "billing" ? billingEnabled : proposalsEnabled)
      ? commercialRequest : undefined;
  const shortcutNonce = shortcut?.nonce;
  useEffect(() => {
    if (shortcutNonce !== undefined) setTab("Comercial");
  }, [shortcutNonce]);
  // Espera a negociação da conversa e a abertura do painel móvel antes de focar.
  const shortcutAction = tab === "Comercial" && notesLoaded ? shortcut?.action : undefined;
  useEffect(() => {
    if (shortcutAction && choosingDeal) dealPicker.current?.focus();
  }, [shortcutAction, choosingDeal]);
  const openShortcut = useCallback((target: HTMLElement, open: () => void) => {
    const frame = requestAnimationFrame(() => {
      if (!target.isConnected || target.closest("[hidden], [inert]")) return;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "start", inline: "nearest" });
      setHandledShortcut(shortcutNonce);
      open();
    });
    return () => cancelAnimationFrame(frame);
  }, [shortcutNonce]);

  // Hasta donde se sabe, contesta: el CRM le despacha (agente conectado e
  // interruptor encendido) y, si hay /health, está en línea.
  const teamInfo = useTeamTurn(conversation.id);
  const externalActive = brain ? externalAnswering(brain) : false;
  // El control es la FUENTE DE VERDAD de la conversación: el agente conectado
  // (por despacho o por /api/bot/*) respeta este flag, así que el toggle opera
  // siempre — `externalActive` solo matiza el texto.
  const aiActive = conversation.aiEnabled && !conversation.handoffAt;

  // Aparte del resto: consultar el /health del cerebro externo puede tardar
  // hasta 2 s, y eso no debe demorar la etapa ni la ficha.
  const loadBrain = useCallback(async () => {
    const b = await fetch("/api/agent/brain-status")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (b) setBrain(b);
  }, []);

  // Carga inicial (incluye notas): se re-ejecuta al cambiar de contacto.
  const refetch = useCallback(async () => {
    void loadBrain();
    const serial = ++dealLoad.current;
    const [detail, stagesRes] = await Promise.all([
      fetch(`/api/contacts/${contactId}?deals=1&leadId=${encodeURIComponent(dealChoice.current)}`).then((r) => (r.ok ? r.json() : null)),
      fetch("/api/pipeline/stages?include=funnels").then((r) => (r.ok ? r.json() : null)),
    ]).catch(() => [null, null]);
    if (serial !== dealLoad.current) return;
    if (detail) {
      setDeals(detail.deals ?? null);
      setCanCreateDeal(!!detail.canCreateDeal);
      const loadedNotes: string = detail.contact?.notes ?? "";
      setNotes(loadedNotes);
      setSavedNotes(loadedNotes);
      setNotesStatus("idle");
      setCurrentStageId(detail.stage?.id ?? null);
      setLeadId(detail.lead?.id ?? null);
      const cents: number | null = detail.lead?.amountCents ?? null;
      setLeadAmountCents(cents);
      setLeadCurrency(detail.lead?.currency ?? null);
      setLeadPriority(detail.lead?.priority ?? null);
      setMonto(cents === null ? "" : (cents / 100).toFixed(2).replace(".", ","));
      setEditandoMonto(false);
      setAnuncio(detail.anuncio ?? null);
    }
    if (stagesRes) {
      setStages(stagesRes.stages);
      setFunnels(stagesRes.funnels);
    }
    setNotesLoaded(true);
  }, [contactId, loadBrain]);

  // Refetch en vivo (etapa/lead + quién responde) SIN tocar las notas, para
  // no pisar lo que el operador esté escribiendo. Lo dispara el SSE.
  const refreshLive = useCallback(async () => {
    void loadBrain();
    const serial = ++dealLoad.current;
    const detail = await fetch(`/api/contacts/${contactId}?deals=1&leadId=${encodeURIComponent(dealChoice.current)}`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (serial !== dealLoad.current) return;
    if (detail) {
      setDeals(detail.deals ?? null);
      setCanCreateDeal(!!detail.canCreateDeal);
      setCurrentStageId(detail.stage?.id ?? null);
      setLeadId(detail.lead?.id ?? null);
      const cents: number | null = detail.lead?.amountCents ?? null;
      setLeadAmountCents(cents);
      setLeadCurrency(detail.lead?.currency ?? null);
      setLeadPriority(detail.lead?.priority ?? null);
      setEditandoMonto((editing) => {
        if (!editing) {
          setMonto(cents === null ? "" : (cents / 100).toFixed(2).replace(".", ","));
        }
        return editing;
      });
      // La imagen del creativo se copia después de que entra el mensaje: este
      // refetch en vivo es lo que la hace aparecer sin recargar.
      setAnuncio(detail.anuncio ?? null);
    }
  }, [contactId, loadBrain]);

  useEffect(() => {
    dealChoice.current = initialChoice.current;
    setDeals(null);
    setLeadId(null);
    setNotesLoaded(false);
    setNotesStatus("idle");
    setEditandoMonto(false);
    // Al cambiar de contacto no puede asomarse el anuncio del anterior.
    setAnuncio(null);
    void refetch();
  }, [refetch]);

  useEffect(() => {
    if (!notesLoaded) return; // la carga inicial ya trae el estado fresco
    void refreshLive();
  }, [refreshKey, notesLoaded, refreshLive]);

  async function resumeConversation() {
    if (resuming) return;
    setResuming(true);
    setResumeError("");
    try {
      await salesAction({ action: "dismiss", conversation: conversation.id });
      onResumed();
    } catch {
      setResumeError("Não foi possível retomar a conversa. Tente novamente.");
    } finally {
      setResuming(false);
    }
  }

  const notesDirty = notesLoaded && notes !== savedNotes;

  async function saveNotes(valueToSave = notes) {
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

  async function saveAmount(cents: number | null) {
    if (!leadId) return;
    setLeadAmountCents(cents);
    setMonto(cents === null ? "" : (cents / 100).toFixed(2).replace(".", ","));
    setEditandoMonto(false);
    const res = await fetch(`/api/pipeline/leads/${encodeURIComponent(leadId)}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ amountCents: cents }),
    }).catch(() => null);
    if (res?.ok) {
      const data = await res.json().catch(() => null);
      if (data?.lead) {
        setLeadAmountCents(data.lead.amountCents ?? null);
        setLeadCurrency(data.lead.currency ?? null);
      }
    } else {
      void refreshLive();
    }
  }

  async function savePriority(priority: PriorityValue | null) {
    if (!leadId) return;
    setLeadPriority(priority);
    const res = await fetch(`/api/pipeline/leads/${encodeURIComponent(leadId)}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ priority }),
    }).catch(() => null);
    if (!res?.ok) void refreshLive();
  }

  const currentStage = stages.find((s) => s.id === currentStageId);
  const currentFunnelName = funnels.find(
    (funnel) => funnel.id === (currentStage?.funnelId ?? "principal"),
  )?.name;
  const moneda = leadCurrency ?? "BRL";
  const montoParseado = monto.trim() ? parseMoneyToCents(monto) : null;
  const montoInvalido = monto.trim().length > 0 && montoParseado === null;

  const stageOptions = currentStage
    ? stages
        .filter(
          (stage) =>
            (stage.funnelId ?? "principal") === (currentStage.funnelId ?? "principal") &&
            stage.kind === "open",
        )
        .sort((a, b) => a.position - b.position)
    : [];
  const stageNumber = stageOptions.findIndex((stage) => stage.id === currentStageId) + 1;
  const leadUrl = leadId && "/pipeline?oferta=" + encodeURIComponent(leadId);
  const human = Boolean(conversation.handoffAt);
  const showAutomated = aiActive && (teamInfo ? teamInfo.live && teamInfo.mode !== "human" : externalActive);

  return (
    <div className={styles.root}>
      <DetailsHeader onClose={onClose} />
      <div className={styles.scroll} ref={viewport}>
        <div className={styles.body}>
          <section aria-label="Contato">
            <div className={styles.identityHeader}>
              <ConversationContactIdentity
                conversation={conversation}
                inDetails
                nameClassName={panel.name}
                phoneClassName="text-text-2"
              />
              {waiting && since && (
                <p
                  className={styles.wait}
                  title={textoMinutos(minutosDeEspera(since, now))}
                  data-status={sla}
                >
                  <Clock size={14} aria-hidden />
                  {sla ? slaLabels[sla] : "Aguardando"} · {minutosCompactos(minutosDeEspera(since, now))}
                </p>
              )}
            </div>
            <div className={styles.contactActions}>
              <button
                type="button"
                className={panel.offerAction}
                aria-haspopup="dialog"
                onClick={() => setOpeningProfile("edit")}
              >
                <Pencil aria-hidden />
                Editar contato
              </button>
              <RegistrationDetails
                onView={() => setOpeningProfile("received")}
                key={contactId}
                refreshKey={registrationRev}
                id={contactId}
                phone={conversation.contact.phone}
                onDraft={onInvoiceDraft}
              />
            </div>
            <ConversationLabels conversationId={conversation.id} contactId={contactId} />
          </section>
        </div>

        <div className={styles.tabs} role="group" aria-label="Seções dos detalhes">
          {["Atendimento", "Comercial", "Integrações"].map((name) => (
            <button
              type="button"
              key={name}
              aria-pressed={tab === name}
              onClick={() => {
                setHandledShortcut(commercialRequest?.nonce);
                setTab(name);
                viewport.current?.scrollTo({ top: 0 });
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <div className={styles.sections}>
          <div className={styles.body} hidden={tab !== "Atendimento"}>
            <section aria-label="Atendimento">
              {assignment && (
                <div className={styles.assignment}>
                  <div className={styles.assignmentLabel}>Responsável pelo atendimento</div>
                  {assignment}
                </div>
              )}

              <div className={styles.aiStatus}>
                <div className={styles.service} data-manual={!showAutomated}>
                  {showAutomated ? <Bot size={17} aria-hidden /> : <Headset size={17} aria-hidden />}
                  <div className="min-w-0">
                    <p className={styles.state}>
                      {human
                        ? "Atendimento humano"
                        : !aiActive
                          ? "IA pausada"
                          : teamInfo
                            ? modes[teamInfo.mode]
                            : showAutomated
                              ? "Assistente de IA"
                              : "Atendimento manual"}
                    </p>
                    <p className={styles.meta}>
                      {human
                        ? (HANDOFF_LABELS[conversation.handoffReason ?? ""] ?? "IA pausada nesta conversa")
                        : !aiActive
                          ? textoPausaHasta(conversation.aiPausedUntil)
                          : showAutomated
                            ? "IA ativa nesta conversa"
                            : "Atendimento pela equipe"}
                    </p>
                  </div>
                  {aiActive ? (
                    <Switch
                      size="sm"
                      checked={aiActive}
                      label="IA nesta conversa"
                      onCheckedChange={() => setEligiendoPausa((v) => !v)}
                    />
                  ) : (
                    <button
                      type="button"
                      className={styles.aiAction}
                      onClick={() =>
                        void onPatchConversation(human ? { reactivate: true } : { aiEnabled: true })
                      }
                    >
                      Reativar IA
                    </button>
                  )}
                </div>

                {eligiendoPausa && aiActive && (
                  <div
                    role="group"
                    aria-label="Pausar a IA"
                    className="mt-3 space-y-3 rounded-xl border border-border bg-background p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold">Pausar a IA</p>
                      <button
                        type="button"
                        aria-label="Cancelar pausa"
                        className={panel.close}
                        onClick={() => setEligiendoPausa(false)}
                      >
                        <X size={14} aria-hidden />
                      </button>
                    </div>
                    <p className="text-xs leading-relaxed text-text-2">
                      Com prazo, a IA volta a responder quando o cliente escrever depois da pausa.
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {OPCIONES_PAUSA.map(({ valor, etiqueta, Icon }) => (
                        <button
                          key={valor}
                          type="button"
                          className={`${panel.offerAction} ${panel.pauseChoice} ${valor === "indefinida" ? "col-span-2" : ""}`}
                          onClick={() => {
                            setEligiendoPausa(false);
                            void onPatchConversation({ aiEnabled: false, pauseFor: valor });
                          }}
                        >
                          <Icon aria-hidden />
                          {etiqueta}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <details
                  key={teamInfo?.turn?.id + ":" + teamInfo?.turn?.state}
                  className={styles.aiMore}
                  open={
                    teamInfo?.turn?.state === "pending" || (brain?.dispatch.active && externalDown(brain))
                  }
                >
                  <summary className={styles.summary}>
                    <Bot size={15} aria-hidden />{" "}
                    {teamInfo?.turn?.state === "pending" ? "Revisão pendente" : "Opções da IA"}
                    <ChevronDown size={15} aria-hidden />
                  </summary>
                  {teamInfo ? (
                    <TurnPanel
                      key={conversation.id + teamInfo.turn?.id + teamInfo.turn?.state}
                      contact={contactId}
                      whatsapp={conversation.channel === "whatsapp"}
                      info={teamInfo}
                      thread={conversation.id}
                    />
                  ) : brain && externalActive ? (
                    <p className="mt-2 flex items-center gap-1.5 text-[11px] text-text-3">
                      <Cable className="h-3.5 w-3.5 shrink-0" strokeWidth={1.7} />
                      {externalAnswerLabel(brain)}
                    </p>
                  ) : brain && brain.dispatch.active && externalDown(brain) ? (
                    <div className="mt-2.5 flex items-start gap-2 rounded-md border border-warning-soft bg-warning-tint p-2.5">
                      <Cable className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning-text" strokeWidth={1.7} />
                      <p className="text-[11px] leading-relaxed text-warning-text">
                        O agente está fora do ar. A equipe pode responder enquanto isso.
                        <Link
                          href="/agent"
                          className="ml-1 whitespace-nowrap font-medium text-brand-text underline underline-offset-2 hover:text-brand"
                        >
                          Ver agente →
                        </Link>
                      </p>
                    </div>
                  ) : brain && brain.dispatch.active ? (
                    <div className="mt-2.5 flex items-start gap-2 rounded-md border border-warning-soft bg-warning-tint p-2.5">
                      <Power className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning-text" strokeWidth={1.7} />
                      <p className="text-[11px] leading-relaxed text-warning-text">
                        O agente está desativado nas configurações.
                        <Link
                          href="/agent"
                          className="ml-1 whitespace-nowrap font-medium text-brand-text underline underline-offset-2 hover:text-brand"
                        >
                          Ver configurações →
                        </Link>
                      </p>
                    </div>
                  ) : brain ? (
                    <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-text-3">
                      <Inbox className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={1.7} />
                      <span>
                        Sem agente conectado.{" "}
                        <Link
                          href="/agent"
                          className="whitespace-nowrap font-medium text-brand-text underline underline-offset-2 hover:text-brand"
                        >
                          Ver agente →
                        </Link>
                      </span>
                    </p>
                  ) : null}
                  {teamInfo && (
                    <ContactMemory
                      key={conversation.id + ":" + contactId}
                      thread={conversation.id}
                      contact={contactId}
                    />
                  )}
                </details>
              </div>
            </section>

            {showMeeting && <ConversationMeeting key={conversation.id} id={conversation.id} />}
            {leadId && (
              <ConversationNextAction
                key={leadId}
                leadId={leadId}
                contactName={conversation.contact.name}
                refreshKey={refreshKey}
              />
            )}

            <details className={styles.line} aria-label="Observações do contato">
              <summary className={styles.summary}>
                <StickyNote size={16} aria-hidden /> Observações do contato
                {notes.trim() && <span className={styles.meta}>1 nota</span>}
                <ChevronDown size={15} aria-hidden />
              </summary>
              <div className="mt-3">
                <Textarea
                  rows={4}
                  aria-label="Observações do contato"
                  placeholder="Ex.: prefere receber propostas por e-mail."
                  value={notes}
                  disabled={!notesLoaded}
                  onChange={(e) => {
                    setNotes(e.target.value);
                    if (notesStatus !== "idle") setNotesStatus("idle");
                  }}
                  onBlur={() => {
                    if (notesDirty) void saveNotes(notes);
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
                      onClick={() => void saveNotes(notes)}
                    >
                      {savingNotes ? "Salvando…" : "Salvar"}
                    </Button>
                  </div>
                )}
                {savingNotes && (
                  <p role="status" className="mt-2 text-xs text-text-3">
                    Salvando…
                  </p>
                )}
                {notesStatus === "saved" && !notesDirty && (
                  <p role="status" className="mt-2 text-xs text-text-3">
                    Observações salvas
                  </p>
                )}
              </div>
            </details>

            {visibility && <div className={styles.line}>{visibility}</div>}
            <details className={styles.origin}>
              <summary className={styles.summary}>
                <Megaphone size={16} aria-hidden /> Origem
                <span className={styles.meta}>
                  {anuncio ? "Anúncio" : CHANNEL_LABEL[conversation.channel]}
                </span>
                <ChevronDown size={15} aria-hidden />
              </summary>
              <div className="grid gap-3 pb-3 text-sm">
                {conversation.instagramOrigin && <p>Comentário · {conversation.instagramOrigin.rule}</p>}
                <MarketingOrigin key={contactId} id={contactId} />
                {anuncio && <AnuncioOrigen anuncio={anuncio} />}
                <p className={styles.meta}>
                  Canal de entrada · {conversation.accountName || CHANNEL_LABEL[conversation.channel]}
                </p>
              </div>
            </details>
            {conversation.channel === "whatsapp" && conversation.contact.phone && (
              <div className={styles.line}>
                <ContactConsent key={contactId} id={contactId} onDraft={onInvoiceDraft} />
              </div>
            )}
          </div>
          <div className={styles.body} hidden={tab !== "Comercial"}>
            {deals && <div className={styles.servicesCard} role="group" aria-label="Serviços e negócios">
              <Link className={styles.servicesTitle} href={"/contatos/servicos?contato=" + encodeURIComponent(contactId)}>
                <Layers size={16} aria-hidden />
                Serviços e negócios
                <span className={styles.servicesCount}>{deals.length}</span>
                <ArrowUpRight size={16} aria-hidden />
              </Link>
              {deals.length === 1 && deals[0]?.id === leadId ? (
                <p className={styles.singleDeal}>{deals[0].title}</p>
              ) : deals.length > 0 && (
                <div className={styles.servicesPicker}>
                  <select
                    ref={dealPicker}
                    value={leadId ?? ""}
                    aria-label="Negociação em contexto"
                    title={deals.find(deal => deal.id === leadId)?.title}
                    onChange={e => {
                      dealChoice.current = e.target.value;
                      setEditandoMonto(false);
                      setLeadId(null);
                      setCurrentStageId(null);
                      void refreshLive();
                    }}
                  >
                    <option disabled value="">Escolha uma negociação</option>
                    {deals.map(d => <option key={d.id} value={d.id}>{d.title} · {d.stage}</option>)}
                  </select>
                  <ChevronDown size={15} aria-hidden />
                </div>
              )}
              {canCreateDeal && <NewDealButton variant="outline" className={styles.newDeal} contactId={contactId} contactName={conversation.contact.name} phone={conversation.contact.phone} onCreated={id => { dealChoice.current=id; setEditandoMonto(false); void refreshLive(); }} />}
            </div>}
            {leadUrl ? (
              <Link className={styles.deal} href={leadUrl}>
                <span>
                  <Workflow size={16} aria-hidden /> Funil de vendas <ArrowUpRight size={16} aria-hidden />
                </span>
                <strong>
                  {leadAmountCents === null
                    ? "Sem valor definido"
                    : formatMoneyCents(leadAmountCents, moneda)}
                </strong>
                {currentFunnelName}
                {stageNumber > 0 && (
                  <span className={styles.progress} aria-hidden>
                    {stageOptions.map((stage, index) => (
                      <i key={stage.id} data-active={index < stageNumber} />
                    ))}
                  </span>
                )}
                <small>
                  {currentStage?.name || conversation.stageName}
                  {stageNumber > 0 && ` · Etapa ${stageNumber} de ${stageOptions.length}`}
                </small>
              </Link>
            ) : (
              notesLoaded && deals && <p className={styles.empty}>
                {deals.length ? "Escolha uma negociação para ver os detalhes." : "Nenhuma negociação vinculada a esta conversa."}
              </p>
            )}
            {purchases}
            {(leadId || proposalsEnabled || billingEnabled) && (
              <div className={styles.commercial}>
                {leadId && (
                  <details>
                    <summary className={styles.summary}>
                      <Flag size={16} aria-hidden /> Prioridade
                      {leadPriority && <PriorityBadge value={leadPriority} />}
                      <ChevronDown size={15} aria-hidden />
                    </summary>
                    <PriorityPicker value={leadPriority} onChange={(value) => void savePriority(value)} />
                  </details>
                )}
                {currentStage && leadId && (
                  <details>
                    <summary className={styles.summary}>
                      <Workflow size={16} aria-hidden /> Alterar funil ou etapa{" "}
                      <ChevronDown size={15} aria-hidden />
                    </summary>
                    <ConversationPipeline
                      key={leadId + ":" + currentStage.id}
                      leadId={leadId}
                      current={currentStage}
                      stages={stages}
                      funnels={funnels}
                      onSaved={(stageId) => {
                        setCurrentStageId(stageId);
                        void refreshLive();
                      }}
                    />
                  </details>
                )}
                {proposalsEnabled && notesLoaded && !choosingDeal && <ConversationProposals
                  key={selectedDeal}
                  leadId={selectedDeal}
                  contactId={contactId}
                  onShortcutReady={shortcutAction === "proposal" ? openShortcut : undefined}
                  context={
                    selectedDeal && currentStage
                      ? {
                          lead: selectedDeal,
                          stage: currentStage.id,
                          conversation: conversation.id,
                          whatsapp: conversation.channel === "whatsapp",
                        }
                      : undefined
                  }
                />}
                {billingEnabled && notesLoaded && !choosingDeal && (
                  <ConversationBilling
                    leadId={selectedDeal}
                    key={conversation.id + ":" + selectedDeal}
                    details
                    deferLookup
                    onShortcutReady={shortcutAction === "billing" ? openShortcut : undefined}
                    onSent={onAgendaSent}
                    contactId={contactId}
                    conversationId={conversation.id}
                  />
                )}
                {leadId && (
                  <details>
                    <summary className={styles.summary}>
                      <NotebookPen aria-hidden />
                      Valor da negociação
                      <ChevronDown aria-hidden />
                    </summary>
                    <div className="mt-3 space-y-3">
                      <div>
                        <p className="kicker mb-2">Valor ({moneda})</p>
                        {editandoMonto ? (
                          <>
                            <Input
                              autoFocus
                              value={monto}
                              onChange={(e) => setMonto(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" && !montoInvalido) {
                                  void saveAmount(montoParseado);
                                }
                                if (e.key === "Escape") {
                                  setEditandoMonto(false);
                                  setMonto(
                                    leadAmountCents === null
                                      ? ""
                                      : (leadAmountCents / 100).toFixed(2).replace(".", ","),
                                  );
                                }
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
                                onClick={() => void saveAmount(montoParseado)}
                              >
                                Salvar
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setEditandoMonto(false);
                                  setMonto(
                                    leadAmountCents === null
                                      ? ""
                                      : (leadAmountCents / 100).toFixed(2).replace(".", ","),
                                  );
                                }}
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
                                leadAmountCents === null
                                  ? "text-sm"
                                  : "text-xl font-semibold tabular-nums text-foreground"
                              }
                            >
                              {leadAmountCents === null
                                ? "Sem valor · adicionar"
                                : formatMoneyCents(leadAmountCents, moneda)}
                            </span>
                            <Pencil size={14} aria-hidden />
                          </button>
                        )}
                      </div>
                    </div>
                  </details>
                )}
                {leadId && (
                  <>
                    <CreateLinkedTask
                      className={panel.offerAction}
                      kind="lead"
                      label="Criar tarefa da negociação"
                      id={leadId}
                      title={"Acompanhar " + conversation.contact.name}
                    />
                    <button
                      className={styles.summary}
                      type="button"
                      onClick={() => setHistory(true)}
                      aria-haspopup="dialog"
                    >
                      <History size={16} aria-hidden /> Histórico do negócio
                    </button>
                  </>
                )}
              </div>
            )}
            {leadUrl && (
              <Link className={styles.openDeal} href={leadUrl}>
                Abrir negociação <ArrowUpRight size={16} aria-hidden />
              </Link>
            )}
          </div>
          <div className={styles.body} hidden={tab !== "Integrações"}>
            {customerPortal &&
              tab === "Integrações" &&
              conversation.channel === "whatsapp" &&
              !conversation.group && (
                <PortalAccess
                  key={conversation.id + ":" + contactId + ":" + registrationRev + ":" + portalRevision}
                  conversation={conversation}
                  edit={() => setOpeningProfile("edit")}
                  onDraft={onInvoiceDraft}
                />
              )}
            {callCenterEnabled && tab === "Integrações" && conversation.channel === "whatsapp" && (
              <CallHistory key={conversation.id} thread={conversation.id} />
            )}
            <h4 className={styles.connectionsTitle}>Conexões e permissões</h4>
            <div className={styles.integrationActions}>
              <details>
                <summary className={styles.summary}>
                  <Radio size={16} aria-hidden /> Canal da conversa
                  <span className={styles.meta}>{CHANNEL_LABEL[conversation.channel]}</span>
                  <ChevronDown size={15} aria-hidden />
                </summary>
                <p className="text-sm text-text-2">
                  {conversation.accountName || CHANNEL_LABEL[conversation.channel]}
                </p>
              </details>
              <button
                type="button"
                className={styles.summary}
                aria-haspopup="dialog"
                onClick={() => setOpeningProfile("edit")}
              >
                <UserRoundCheck size={16} aria-hidden /> Cadastro no CRM
                <span className={styles.meta}>Vinculado</span>
              </button>
              <ProspectContactLinks contactId={contactId} />
              {legal && (
                <Link
                  className={panel.offerAction}
                  href={`/advocacia?guia=triagem&conversa=${encodeURIComponent(conversation.id)}`}
                >
                  <Scale aria-hidden /> Abrir triagem jurídica
                </Link>
              )}
              {customerPortal && (
                <Link
                  className={panel.offerAction}
                  href={`/atendimento-portal?contato=${encodeURIComponent(contactId)}`}
                >
                  <Headset aria-hidden /> Portal do cliente
                </Link>
              )}
              <FencePanel
                inConversation
                key={contactId}
                id={contactId}
                name={conversation.contact.name}
                onDraft={onInvoiceDraft}
              />
            </div>
            {showBusinessRecords && tab === "Integrações" && (
              <BusinessRecordPanel
                key={conversation.id + ":" + contactId}
                conversationId={conversation.id}
                contactId={contactId}
                refreshKey={refreshKey}
              />
            )}
          </div>
        </div>
      </div>
      <ConversationActions
        error={
          resumeError && (
            <p role="alert" className="text-xs text-danger-text">
              {resumeError}
            </p>
          )
        }
        onDelete={onDeleteConversation && (() => setConfirmingDelete(true))}
        manage={
          <ArchiveAction
            withText
            feedback={Boolean(feedback && conversation.feedbackAvailable)}
            target={{ conversationId: conversation.id }}
            archived={conversation.archived}
            onDone={onArchiveChange}
          />
        }
      >
        <ConversationFollowup key={conversation.id} conversation={conversation.id} />
        {agenda && (
          <ChatAgenda
            key={conversation.id}
            noticeOrigin={conversation.archived ? undefined : "inbox"}
            group={conversation.group}
            target={{ conversationId: conversation.id }}
            leadId={leadId}
            canLinkDeal={canCreateDeal}
            contactId={contactId}
            name={conversation.contact.name}
            onSent={onAgendaSent}
            uazapi={conversation.composer.uazapi}
            whatsapp={conversation.channel === "whatsapp"}
            allowAudio={conversation.channel === "whatsapp" && conversation.composer.media}
            sidebar
          />
        )}
        {conversation.postponedUntil ? (
          <button
            type="button"
            className={panel.offerAction}
            disabled={resuming}
            onClick={() => void resumeConversation()}
          >
            <RotateCcw aria-hidden />
            {resuming ? "Retomando…" : "Retomar agora"}
          </button>
        ) : (
          <Snooze key={conversation.id} id={conversation.id} onSaved={onArchiveChange} />
        )}
        <CreateLinkedTask
          kind="conversation"
          id={conversation.id}
          title={"Acompanhar " + conversation.contact.name}
          className={panel.offerAction}
        />
      </ConversationActions>
      {history && leadId && (
        <CrmDialog title="Histórico do negócio" icon={History} onClose={() => setHistory(false)}>
          <LeadActivity id={leadId} stage={currentStageId ?? ""} version={refreshKey} />
        </CrmDialog>
      )}

      {openingProfile && (
        <ProfileDialog
          showRegistration={openingProfile === "received"}
          contact={{
            id: contactId,
            channel: conversation.channel,
            name: conversation.contact.name,
            phone: conversation.contact.phone,
            notes,
            aiPaused: !conversation.aiEnabled,
          }}
          onClose={() => setOpeningProfile(false)}
          onSaved={() => {
            setOpeningProfile(false);
            refreshPortal((x) => x + 1);
            void refetch();
          }}
        />
      )}

      {confirmingDelete && onDeleteConversation && (
        <DeleteConversationDialog
          contactName={conversation.contact.name}
          onCancel={() => setConfirmingDelete(false)}
          onConfirm={onDeleteConversation}
        />
      )}
    </div>
  );
}
