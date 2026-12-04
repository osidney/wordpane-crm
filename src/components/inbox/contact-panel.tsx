"use client";
import { ProspectContactLinks } from "@/components/prospecting/contact-links";
import {SalesTools,Snooze} from "@/components/pipeline/sales-tools";
import { ConversationPipeline } from "./conversation-pipeline";
import {FencePanel} from "@/components/clientfence/panel";

import { ArchiveAction } from "./archive-action";
import { ConversationBilling } from "@/components/asaas/conversation-billing";
import { ConversationNextAction } from "./conversation-next-action";

import detail from "./conversation-detail.module.css";
import { ConversationComments } from "./conversation-comments";
import type { NotaDto } from "@/lib/notas";
import { PanelsTopLeft, Kanban, MessagesSquare, Headset, NotebookPen, BriefcaseBusiness } from "lucide-react";
import { HANDOFF_LABELS } from "@/lib/eventos-hilo";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Cable,
  ChevronRight,
  Inbox,
  Power,
  Trash2,
  UserRound,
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
  FichaDto,
  FichaValue,
  StageDto,
} from "@/lib/types";
import { cn, formatPhone } from "@/lib/utils";
import { AnuncioOrigen } from "@/components/anuncio-origen";
import panel from "@/components/customer-panel.module.css";
import { ChannelBadge } from "@/components/channel-badge";
import { CHANNEL_LABEL } from "@/lib/channels";
import { CustomerAvatar } from "./customer-avatar";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { FichaPanel } from "@/components/ficha-panel";
import { DeleteConversationDialog } from "./delete-conversation-dialog";

type DuracionPausa = "1h" | "manana" | "indefinida";

/** 076 — Las tres duraciones de la pausa manual. */
const OPCIONES_PAUSA: { valor: DuracionPausa; etiqueta: string }[] = [
  { valor: "1h", etiqueta: "1 hora" },
  { valor: "manana", etiqueta: "Até amanhã" },
  { valor: "indefinida", etiqueta: "Indefinida" },
];

/** «En pausa hasta las 15:30», «… hasta mañana, 09:00» o «En pausa». */
function textoPausaHasta(iso: string | null): string {
  if (!iso) return "Pausada";
  const fin = new Date(iso);
  if (fin.getTime() <= Date.now()) return "Pausada · volta quando o cliente escrever";
  const hora = fin.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", hour12: false });
  const mismoDia = fin.toDateString() === new Date().toDateString();
  return mismoDia ? `Pausada até ${hora}` : `Pausada até amanhã, ${hora}`;
}

export function ContactPanel({
  conversation,
  comments, onComment,
  onInvoiceDraft,
  refreshKey = 0,
  onPatchConversation,
  onDeleteConversation,
  onArchiveChange,
  onClose,
}: {
  conversation: ConversationDto;
  comments: NotaDto[];
  onComment:(text:string)=>Promise<string|null>;
  /** Aumenta con cada evento SSE relevante: dispara un refetch en vivo. */
  onInvoiceDraft?:(text:string)=>void;
  refreshKey?: number;
  onPatchConversation: (patch: {
    aiEnabled?: boolean;
    reactivate?: boolean;
    /** 076 — Cuánto dura la pausa al apagar la IA. */
    pauseFor?: DuracionPausa;
  }) => Promise<void>;
  /** 026 — Ausente = quien mira no puede eliminar: no se le ofrece. */
  onArchiveChange: () => void;
  onDeleteConversation?: (alsoContact: boolean) => Promise<string | null>;
  onClose: () => void;
}) {
  const scroll = useRef<HTMLDivElement>(null);
  const [view,setView] = useState<"summary"|"deal"|"team">("summary");
  const [noteStatus,setNoteStatus] = useState("");
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  // 076 — Al apagar la IA se pregunta por cuánto tiempo.
  const [eligiendoPausa, setEligiendoPausa] = useState(false);
  const [notes, setNotes] = useState("");
  const [ficha, setFicha] = useState<FichaDto>({});
  const [notesLoaded, setNotesLoaded] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);
  const [stages, setStages] = useState<StageDto[]>([]);
  const [funnels, setFunnels] = useState<{id:string;name:string}[]>([]);
  const [currentStageId, setCurrentStageId] = useState<string | null>(null);
  const [leadId, setLeadId] = useState<string | null>(null);
  // 018: de qué anuncio llegó; null si escribió por su cuenta.
  const [anuncio, setAnuncio] = useState<AnuncioDto | null>(null);
  // Quién responde: el agente conectado (036: el CRM no trae uno), conectado
  // pero apagado, o nadie (bandeja manual). Sin esto, el toggle diría
  // «Respondiendo» cuando no contesta nadie.
  const [brain, setBrain] = useState<BrainStatusDto | null>(null);

  const contactId = conversation.contact.id;

  // Hasta donde se sabe, contesta: el CRM le despacha (agente conectado e
  // interruptor encendido) y, si hay /health, está en línea.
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
      setNotes(detail.contact?.notes ?? "");
      setFicha(detail.contact?.ficha ?? {});
      setCurrentStageId(detail.stage?.id ?? null);
      setLeadId(detail.lead?.id ?? null);
      setAnuncio(detail.anuncio ?? null);
    }
    if (stagesRes) {setStages(stagesRes.stages);setFunnels(stagesRes.funnels);}
    setNotesLoaded(Boolean(detail));
    if (!detail) setNoteStatus("Não foi possível carregar as observações.");
  }, [contactId, loadBrain]);

  // Refetch en vivo (etapa/lead + quién responde) SIN tocar las notas, para
  // no pisar lo que el operador esté escribiendo. Lo dispara el SSE.
  const refreshLive = useCallback(async () => {
    void loadBrain();
    const detail = await fetch(`/api/contacts/${contactId}`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (detail) {
      // La ficha SÍ se refresca en vivo: el agente la va llenando mientras la
      // conversación ocurre, y verla aparecer sola es justo para lo que sirve.
      // No pisa una edición a medias — el borrador vive dentro del panel.
      setFicha(detail.contact?.ficha ?? {});
      setCurrentStageId(detail.stage?.id ?? null);
      setLeadId(detail.lead?.id ?? null);
      // La imagen del creativo se copia después de que entra el mensaje: este
      // refetch en vivo es lo que la hace aparecer sin recargar.
      setAnuncio(detail.anuncio ?? null);
    }
  }, [contactId, loadBrain]);

  useEffect(() => {
    setNotesLoaded(false);
    // Al cambiar de contacto no puede asomarse el anuncio del anterior.
    setAnuncio(null);
    void refetch();
  }, [refetch]);

  useEffect(() => {
    if (!notesLoaded) return; // la carga inicial ya trae el estado fresco
    void refreshLive();
  }, [refreshKey, notesLoaded, refreshLive]);



  /** Manda SOLO lo que cambió: el servidor hace merge (ver `server/bot/ficha`). */
  async function saveFicha(patch: Record<string, FichaValue | null>) {
    setFicha((prev) => {
      const next = { ...prev };
      for (const [k, v] of Object.entries(patch)) {
        if (v === null) delete next[k];
        else next[k] = v;
      }
      return next; // optimista: el refetch de abajo confirma
    });
    await fetch(`/api/contacts/${contactId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ficha: patch }),
    }).catch(() => null);
    void refreshLive();
  }

  async function saveNotes() {
    setSavingNotes(true);
    setNoteStatus("");
    const response = await fetch(`/api/contacts/${contactId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ notes }),
    }).catch(() => null);
    setSavingNotes(false);
    setNoteStatus(response?.ok ? "Observações salvas." : "Não foi possível salvar. Tente novamente.");
  }

  const currentStage = stages.find(s => s.id === currentStageId);

  return (
    <div className="flex h-full flex-col">
      <header className={panel.header}>
        <h3 className={panel.heading}>
          <span className={panel.headingIcon}><UserRound size={17} aria-hidden /></span>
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

      <div ref={scroll} className={detail.scroll}>
        {/* Contacto */}
        <section className={detail.identity}>
          <div className="flex items-center gap-3">
            <CustomerAvatar
              name={conversation.contact.name}
              channel={conversation.channel} seed={conversation.contact.id}
              size="lg"
            />
            <div className="min-w-0">
              <p className={panel.name}>
                {conversation.contact.name}
              </p>
              <span className={panel.channel}>
                <ChannelBadge channel={conversation.channel} />
                {CHANNEL_LABEL[conversation.channel]}{conversation.accountName && " · " + conversation.accountName}
              </span>
              <p className="mt-0.5 text-xs text-text-3">
                {formatPhone(conversation.contact.phone)}
              </p>
            </div>
          </div>

        </section>
        <nav className={detail.views} aria-label="Seções dos detalhes">
          {([{id:"summary",label:"Resumo",icon:PanelsTopLeft},{id:"deal",label:"Negociação",icon:Kanban},{id:"team",label:"Equipe",icon:MessagesSquare}] as const).map(({id,label,icon:Icon})=>
            <button type="button" key={id} aria-pressed={view===id} onClick={()=>{setView(id);scroll.current?.scrollTo({top:0});}}><Icon size={15} aria-hidden/>{label}{id==="team" && comments.length>0 && <small>{comments.length}</small>}</button>)}
        </nav>
        <div className={detail.stack} hidden={view!=="summary"}>
        <div className={detail.resources}>
          <ProspectContactLinks contactId={contactId} />
            <FencePanel key={contactId} id={contactId} name={conversation.contact.name} onDraft={onInvoiceDraft}/>
        </div>
        <section aria-label="Atendimento">
          <h4 className={detail.title}><Headset size={16}/>Atendimento</h4>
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

          <div className="mt-3 rounded-md border bg-subtle px-3 py-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13px] font-medium">IA nesta conversa</p>
                <p className="text-[11px] text-text-3">
                  {conversation.handoffAt
                    ? "Pausada · atendimento humano"
                    : !conversation.aiEnabled
                      ? textoPausaHasta(conversation.aiPausedUntil)
                      : externalActive
                        ? "Respondendo"
                        : "Ativada"}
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
                className="mt-2.5 rounded-md border bg-background p-2.5"
              >
                <p className="text-[12px] font-medium">Por quanto tempo deseja pausar a IA?</p>
                <p className="mt-0.5 text-[11px] text-text-3">
                  Quando a pausa terminar, a IA voltará a responder assim que o cliente enviar uma mensagem.
                </p>
                <div className="mt-2 grid grid-cols-3 gap-1.5">
                  {OPCIONES_PAUSA.map((o) => (
                    <Button
                      key={o.valor}
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEligiendoPausa(false);
                        void onPatchConversation({ aiEnabled: false, pauseFor: o.valor });
                      }}
                    >
                      {o.etiqueta}
                    </Button>
                  ))}
                </div>
                <button
                  type="button"
                  className="mt-2 text-[11px] text-text-3 underline underline-offset-2 hover:text-foreground"
                  onClick={() => setEligiendoPausa(false)}
                >
                  Cancelar
                </button>
              </div>
            )}

            {brain && externalActive ? (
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
                  O agente está offline. Quando a conexão voltar, ele poderá responder novamente.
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
                  O agente está conectado e desativado. O atendimento é manual.
                  <Link
                    href="/agent"
                    className="ml-1 whitespace-nowrap font-medium text-brand-text underline underline-offset-2 hover:text-brand"
                  >
                    Ativar →
                  </Link>
                </p>
              </div>
            ) : brain ? (
              <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-text-3">
                <Inbox className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={1.7} />
                <span>
                  O atendimento é manual enquanto nenhum agente estiver conectado.{" "}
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

          {anuncio && (
            <div className="mt-3">
              <AnuncioOrigen anuncio={anuncio} />
            </div>
          )}
        </section>

        <Snooze key={conversation.id} id={conversation.id} onSaved={onArchiveChange}/>
        {/* Ficha: lo que se SABE del lead. Va antes de Notas —lo que alguien
            OPINA— porque es lo que se consulta a mitad de una conversación. */}
        <FichaPanel ficha={ficha} onSave={saveFicha} />

        {/* Notas */}
        <section className={cn("p-4", onDeleteConversation && "border-b")}>
          <label htmlFor="contact-observations" className={detail.title}><NotebookPen size={16}/>Observações do contato</label>
          <Textarea
            id="contact-observations"
            rows={3}
            placeholder="Endereço, preferência de pagamento ou outra informação do contato…"
            value={notes}
            disabled={!notesLoaded || savingNotes}
            onChange={(e) => {setNotes(e.target.value);setNoteStatus("");}}
          />
          <Button
            size="sm"
            variant="secondary"
            className="mt-2"
            disabled={savingNotes || !notesLoaded}
            onClick={() => void saveNotes()}
          >
            {savingNotes ? "Salvando…" : "Salvar observações"}
          </Button>
          {noteStatus && <p role="status" className="mt-2 text-xs text-text-2">{noteStatus}</p>}
        </section>

        {/* 026 — Al fondo y sin color de alarma: está a la mano de quien la
            busca, no en el camino de quien solo vino a leer la ficha. */}
        <section className="space-y-3 p-4">
            <ArchiveAction withText target={{conversationId:conversation.id}} archived={conversation.archived} onDone={onArchiveChange}/>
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
          </section>
        </div>
        <div className={detail.stack} hidden={view!=="deal"}>
        {currentStage && leadId && (
          <ConversationPipeline key={leadId+":"+currentStage.id} leadId={leadId} current={currentStage}
            stages={stages} funnels={funnels} onSaved={stageId=>{setCurrentStageId(stageId);void refreshLive();}} />
        )}

        {leadId && (
          <section aria-label="Ações da oferta" className="border-b p-4">
            <h4 className={detail.title}><BriefcaseBusiness size={16}/>Ações da oferta</h4>
            {currentStage && <SalesTools key={leadId} lead={leadId} conversation={conversation.id} stage={currentStage.id}/>}
            <div className="flex flex-wrap gap-2">
              <ConversationNextAction key={leadId} leadId={leadId} />
              {conversation.channel === "whatsapp" && <ConversationBilling key={conversation.id} detailsLead={leadId} contactId={contactId} conversationId={conversation.id} />}
            </div>
          </section>
        )}

          {!leadId && <section className={detail.empty}><Kanban size={22}/><p>{notesLoaded ? "Nenhuma negociação vinculada a esta conversa." : "Consultando negociação…"}</p></section>}
        </div>
        <div className={detail.stack} hidden={view!=="team"}>
          <ConversationComments comments={comments} onSave={onComment}/>
        </div>
      </div>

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
