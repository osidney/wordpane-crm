"use client";
import { RecordLabels } from "@/components/record-labels";
import {ContactLabels} from "@/components/contact-labels"
import { callCenterEnabled } from "@/lib/call-availability";
import {PortalAccess} from "./portal-access";
import { CallHistory } from "./agent-calls";
import {ContactMemory} from "@/components/agent/contact-memory";
import {useTeamTurn,TurnPanel} from "@/components/agent/inbox-turn";
import {modes} from "@/lib/agent-team";
import { StageBadge } from "@/components/pipeline/stage-badge";
import { useReloj } from "@/components/esperando/estado";
import { esperaInicio, estaEsperando, minutosDeEspera, minutosCompactos, textoMinutos } from "@/lib/esperando";
import { slaLabels, slaStatus } from "@/lib/sla";
import { BusinessRecordPanel } from "./business-record-panel";
import { ShopOrderPanel } from "./shop-order-panel";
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
import { ProfileDialog } from "@/components/contacts/profile-dialog";
import { PriorityPicker } from "@/components/pipeline/priority-picker";
import { CreateLinkedTask } from "@/components/tasks/create-linked-task";

import { HANDOFF_LABELS } from "@/lib/eventos-hilo";
import { formatMoneyCents, parseMoneyToCents } from "@/lib/money";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  Archive,
  Scale,
  Cable,
  CalendarClock,
  ChevronDown,
  ChevronRight,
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
  Trash2,
  UserRound,
  Bot,
  X,
} from "lucide-react";
import {
  externalAnswerLabel,
  externalAnswering,
  externalDown,
  type BrainStatusDto,
} from "@/lib/brain-status";
import type {
  AnuncioDto,
  ConversationDto,
  PriorityValue,
  StageDto,
} from "@/lib/types";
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
  conversation,
  assignment,
  visibility,
  agenda,
  customerPortal,
  feedback,
  legal,
  shopOrders,
  showBusinessRecords,
  onShopOrderDraft,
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
  conversation: ConversationDto;
  assignment?: ReactNode;
  visibility?: ReactNode;
  agenda?: boolean;
  customerPortal?: boolean;
  feedback?: boolean;
  legal?: boolean;
  shopOrders?: boolean;
  showBusinessRecords?: boolean;
  onShopOrderDraft?: (text:string)=>void;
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
  const [portalRevision,refreshPortal]=useState(0);
  const [tab, setTab] = useState("Atendimento");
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
  const proposalsEnabled = useProposalsEnabled();

  // Hasta donde se sabe, contesta: el CRM le despacha (agente conectado e
  // interruptor encendido) y, si hay /health, está en línea.
  const teamInfo=useTeamTurn(conversation.id);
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
    const [detail, stagesRes] = await Promise.all([
      fetch(`/api/contacts/${contactId}`).then((r) => (r.ok ? r.json() : null)),
      fetch("/api/pipeline/stages?include=funnels").then((r) => (r.ok ? r.json() : null)),
    ]).catch(() => [null, null]);
    if (detail) {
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
    const detail = await fetch(`/api/contacts/${contactId}`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (detail) {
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
  const currentFunnelName = funnels.find((funnel) => funnel.id === (currentStage?.funnelId ?? "principal"))?.name;
  const moneda = leadCurrency ?? "BRL";
  const montoParseado = monto.trim() ? parseMoneyToCents(monto) : null;
  const montoInvalido = monto.trim().length > 0 && montoParseado === null;

  return (
    <div className="flex h-full flex-col font-sans">
      <header className={panel.header}>
        <h3 className={panel.heading}>
          <span className={panel.headingIcon}>
            <UserRound size={17} aria-hidden />
          </span>
          Detalhes da conversa
        </h3>
        <button
          onClick={onClose}
          aria-label="Ocultar painel"
          className={panel.close}
        >
          <ChevronRight className="h-4 w-4" strokeWidth={1.7} />
        </button>
      </header>

      <div className={styles.scroll}>
      <div className={`${panel.body} ${styles.body}`}>
        <section className={styles.contactCard} aria-label="Contato">
          <div className={styles.identityHeader}>
            <ConversationContactIdentity
              conversation={conversation}
              inDetails
              nameClassName={panel.name}
              phoneClassName="text-text-2"
            />
        {waiting && since && <p className={styles.wait} title={textoMinutos(minutosDeEspera(since, now))} data-status={sla}>
          <Clock size={14} aria-hidden />{sla ? slaLabels[sla] : "Aguardando"} · {minutosCompactos(minutosDeEspera(since, now))}
        </p>}
          </div>
          <div className={`${panel.offerActions} ${panel.alignedActions} ${styles.contactActions}`}>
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
            <ProspectContactLinks contactId={contactId} />
          </div>
          <RecordLabels kind="conversation" key={"conversation-"+conversation.id} id={conversation.id} />
          <ContactLabels key={contactId} id={contactId}/>
          {conversation.channel === "whatsapp" && conversation.contact.phone &&
            <ContactConsent key={contactId} id={contactId} onDraft={onInvoiceDraft}/>}
        </section>


      </div>
      <div className={styles.tabs} role="group" aria-label="Seções dos detalhes">
        {["Atendimento", "Comercial", "Integrações"].map(name =>
          <button type="button" key={name} aria-pressed={tab === name}
            onClick={() => setTab(name)}>{name}</button>
        )}
      </div>
      <div className={styles.sections}>
        <div className={`${panel.body} ${styles.body}`} hidden={tab !== "Atendimento"}>
        <section aria-label="Atendimento">
          {assignment && (
            <div className={styles.assignment}>
              <div className={styles.assignmentLabel}>
                <UserRound size={15} aria-hidden />
                Responsável pelo atendimento
              </div>
              {assignment}
            </div>
          )}
          {conversation.handoffAt && (
            <div className="mt-3 rounded-md border border-warning-soft bg-warning-tint p-3">
              <p className="flex items-center gap-1.5 text-[13px] font-medium text-warning-text">
                <UserRound className="h-4 w-4" strokeWidth={1.7} /> Atendimento humano
              </p>
              <p className="mt-1 text-xs text-warning-text opacity-80">
                {HANDOFF_LABELS[conversation.handoffReason ?? ""] ??
                  "A IA está pausada nesta conversa."}
              </p>
              <Button
                size="sm"
                variant="outline"
                className="mt-2 w-full"
                onClick={() => void onPatchConversation({ reactivate: true })}
              >
                Reativar IA
              </Button>
            </div>
          )}

          <div className={styles.aiStatus}>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className={styles.state}>
                  <Bot size={16} className="text-brand-text" aria-hidden />
                  {conversation.handoffAt || !aiActive
                    ? "IA pausada"
                    : teamInfo?modes[teamInfo.mode]: externalActive ? "IA ativa" : "Atendimento manual"}
                </p>
                <p className="text-[11px] text-text-3">
                  {conversation.handoffAt
                    ? "Pausada para atendimento da equipe"
                    : !aiActive
                      ? textoPausaHasta(conversation.aiPausedUntil)
                      : teamInfo ? teamInfo.live&&teamInfo.mode!=="human"?"Central de agentes":"Atendimento pela equipe" : externalActive
                        ? "Respostas automáticas nesta conversa"
                        : "A equipe pode responder por aqui"}
                </p>
              </div>
              <Switch
                size="sm"
                checked={aiActive}
                label="IA nesta conversa"
                onCheckedChange={() => {
                  if (aiActive) {
                    // 076: apagar pregunta por cuánto; encender es inmediato.
                    setEligiendoPausa((v) => !v);
                    return;
                  }
                  // Encender saca también del traspaso: el interruptor dice
                  // «en pausa» y encenderlo es «que vuelva la IA».
                  void onPatchConversation(
                    conversation.handoffAt ? { reactivate: true } : { aiEnabled: true }
                  );
                }}
              />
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

            {teamInfo?<TurnPanel key={conversation.id+teamInfo.turn?.id+teamInfo.turn?.state} contact={contactId} whatsapp={conversation.channel==="whatsapp"} info={teamInfo} thread={conversation.id}/>:brain && externalActive ? (
              <p className="mt-2 flex items-center gap-1.5 text-[11px] text-text-3">
                <Cable className="h-3.5 w-3.5 shrink-0" strokeWidth={1.7} />
                {externalAnswerLabel(brain)}
              </p>
            ) : brain && brain.dispatch.active && externalDown(brain) ? (
              <div className="mt-2.5 flex items-start gap-2 rounded-md border border-warning-soft bg-warning-tint p-2.5">
                <Cable
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning-text"
                  strokeWidth={1.7}
                />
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
                <Power
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning-text"
                  strokeWidth={1.7}
                />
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
          </div>

          {teamInfo && <ContactMemory key={conversation.id + ":" + contactId} thread={conversation.id} contact={contactId} />}

          {visibility && <div className={styles.access}>{visibility}</div>}
          <MarketingOrigin key={contactId} id={contactId}/>
          {anuncio && (
            <div className="mt-3">
              <AnuncioOrigen anuncio={anuncio} />
            </div>
          )}
        </section>

        {leadId && (
          <ConversationNextAction
            key={leadId}
            leadId={leadId}
            contactName={conversation.contact.name}
            refreshKey={refreshKey}
          />
        )}

        <details aria-label="Observações do contato">
          <summary className={`${panel.disclosure} ${styles.summary}`}>
            <span className={styles.sectionIcon}><StickyNote size={16} aria-hidden /></span>
            <span className="kicker">Observações do contato</span>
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
            {savingNotes && <p role="status" className="mt-2 text-xs text-text-3">Salvando…</p>}
            {notesStatus === "saved" && !notesDirty && (
              <p role="status" className="mt-2 text-xs text-text-3">Observações salvas</p>
            )}
          </div>
        </details>

        </div>
        <div className={`${panel.body} ${styles.body}`} hidden={tab !== "Comercial"}>
          {!leadId && !proposalsEnabled && conversation.channel !== "whatsapp" && <p className="p-3 text-sm text-text-2">Nenhuma negociação vinculada a esta conversa.</p>}
        {(leadId || proposalsEnabled || conversation.channel === "whatsapp") && (
          <details open aria-label="Negociação">
            <summary className={`${panel.disclosure} ${styles.summary}`}>
              <span className={styles.sectionIcon}><Workflow size={16} aria-hidden /></span>
              <span className={styles.summaryText}>
                <span className="kicker">Negociação</span>
                {currentStage && (
                  <span className={styles.summaryMeta}>
                    {currentFunnelName && currentFunnelName + " · "}<StageBadge name={currentStage.name} color={currentStage.color} />
                  </span>
                )}
                {leadId && (
                  <span className={styles.dealValue}>
                    {leadAmountCents === null ? "Sem valor" : formatMoneyCents(leadAmountCents, moneda)}
                  </span>
                )}
              </span>
              <ChevronDown size={15} aria-hidden />
            </summary>
            <div className={styles.expanded}>
              {currentStage && leadId && (
                <div className={styles.pipeline}>
                  <h5 className={styles.fieldLabel}>Funil de vendas</h5>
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
                </div>
              )}
              <div className={`${panel.offerActions} ${panel.alignedActions}`}>
                <ConversationProposals
                  contactId={contactId}
                  context={leadId && currentStage ? {
                    lead: leadId,
                    stage: currentStage.id,
                    conversation: conversation.id,
                    whatsapp: conversation.channel === "whatsapp",
                  } : undefined}
                />
                {conversation.channel === "whatsapp" && (
                  <ConversationBilling
                    key={conversation.id}
                    details
                    contactId={contactId}
                    conversationId={conversation.id}
                  />
                )}
                {leadId && (
                  <details>
                    <summary className={`${panel.offerAction} ${panel.disclosure} cursor-pointer`}>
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
                                      : (leadAmountCents / 100).toFixed(2).replace(".", ",")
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
                                      : (leadAmountCents / 100).toFixed(2).replace(".", ",")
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
                    <div>
                      <p className="kicker mb-2">Prioridade</p>
                      <PriorityPicker
                        value={leadPriority}
                        onChange={(value) => void savePriority(value)}
                      />
                    </div>
                    <CreateLinkedTask
                      className={panel.offerAction}
                      kind="lead"
                      label="Criar tarefa da negociação"
                      id={leadId}
                      title={"Acompanhar " + conversation.contact.name}
                    />
                  </>
                )}
              </div>
            </div>
          </details>
        )}

        </div>
        <div className={`${panel.body} ${styles.body}`} hidden={tab !== "Integrações"}>
        {customerPortal && tab === "Integrações" && conversation.channel==="whatsapp" && !conversation.group &&
          <PortalAccess key={conversation.id+":"+contactId+":"+registrationRev+":"+portalRevision}
            conversation={conversation} edit={()=>setOpeningProfile("edit")} onDraft={onInvoiceDraft}/>}
        {callCenterEnabled && tab === "Integrações" && conversation.channel === "whatsapp" && <CallHistory key={conversation.id} thread={conversation.id}/>}
        {showBusinessRecords&&<BusinessRecordPanel key={conversation.id} conversationId={conversation.id} refreshKey={refreshKey}/>}

        {shopOrders&&<ShopOrderPanel key={conversation.id} conversationId={conversation.id} channel={conversation.channel} onDraft={onShopOrderDraft}/>}

          <div className={`${panel.offerActions} ${panel.alignedActions} ${styles.integrationActions}`}>
            {legal && <Link className={panel.offerAction} href={`/advocacia?guia=triagem&conversa=${encodeURIComponent(conversation.id)}`}><Scale aria-hidden /> Abrir triagem jurídica</Link>}
            {customerPortal && <Link className={panel.offerAction} href={`/atendimento-portal?contato=${encodeURIComponent(contactId)}`}>
              <Headset aria-hidden /> Portal do cliente
            </Link>}
            <FencePanel
              inConversation
              key={contactId}
              id={contactId}
              name={conversation.contact.name}
              onDraft={onInvoiceDraft}
            />
          </div>
          <p className={styles.empty}>Nenhuma integração disponível para este contato.</p>
        </div>
      </div>
      <div className={`${panel.body} ${styles.body} ${styles.common}`}>
        <section aria-label="Ações da conversa">
          <h4 className={styles.sectionTitle}>
            Ações rápidas
          </h4>
          <div className={`${panel.offerActions} ${panel.alignedActions} ${styles.quick}`}>
            <ConversationFollowup key={conversation.id} conversation={conversation.id}/>
            {agenda && (
              <ChatAgenda
                target={{ conversationId: conversation.id }}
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
              <>
                <button type="button" className={panel.offerAction} disabled={resuming} onClick={() => void resumeConversation()}>
                  <RotateCcw aria-hidden />
                  {resuming ? "Retomando…" : "Retomar agora"}
                </button>
                {resumeError && <p role="alert" className="text-xs text-danger-text">{resumeError}</p>}
              </>
            ) : (
              <Snooze key={conversation.id} id={conversation.id} onSaved={onArchiveChange} />
            )}
            <CreateLinkedTask kind="conversation" id={conversation.id}
              title={"Acompanhar " + conversation.contact.name} className={panel.offerAction} />
          </div>
        </section>

        <details aria-label="Gerenciar conversa">
          <summary className={`${panel.disclosure} ${styles.summary}`}>
            <span className={styles.sectionIcon}><Archive size={16} aria-hidden /></span>
            <span className="kicker">Gerenciar conversa</span>
            <ChevronDown size={15} aria-hidden />
          </summary>
          <div className={`${styles.expanded} space-y-3`}>
            <ArchiveAction
              withText
              feedback={Boolean(feedback && conversation.feedbackAvailable)}
              target={{ conversationId: conversation.id }}
              archived={conversation.archived}
              onDone={onArchiveChange}
            />
            {onDeleteConversation && (
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                className="flex items-center gap-1.5 rounded text-[13px] text-text-3 transition-colors hover:text-danger-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.7} />
                Excluir conversa…
              </button>
            )}
          </div>
        </details>
      </div>

      </div>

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
            refreshPortal(x=>x+1);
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
