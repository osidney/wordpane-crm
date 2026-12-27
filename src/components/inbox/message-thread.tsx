"use client";
import { ImagePreview } from "./image-preview";
import { useThreadPosition } from "./use-thread-position";
import {MessageAuthor} from "./care";

import {SourceEvidence} from "@/components/agent/source-evidence";
import { Ticket } from "lucide-react";
import { TicketDialog } from "@/components/clientfence/ticket-dialog";
import { displayGroupText, mentionNumber } from "@/lib/whatsapp-group-mentions";
import { mentionElementId } from "@/lib/mentions";
import { useMentionFocus, useMentionNote } from "@/components/mentions/use-note-focus";

import { useRouter } from "next/navigation";
import { TasksModuleContext } from "@/components/tasks/module-context";
import { defaultRangeExtractor, useVirtualizer, type Range } from "@tanstack/react-virtual";
import { useContext, useCallback, useMemo, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  ArrowRightLeft,
  Bot,
  CheckCheck,
  Clock3,
  Copy,
  FileText, ListTodo,
  Forward,
  Lock,
  MapPin,
  MoreHorizontal,
  Pencil,
  Paperclip,
  Reply,
  Smartphone,
  Sparkles,
  Trash2,
  UserRound,
  UserRoundCheck,
} from "lucide-react";
import { createPortal } from "react-dom";
import { intercalarNotas, type NotaDto } from "@/lib/notas";
import type { EventoHiloDto } from "@/lib/eventos-hilo";
import {
  claseReenvio,
  desplazamientoBurbuja,
  DESLIZAR_PARA_CITAR_PX,
  nombreReenvio,
  PULSACION_LARGA_MS,
  sueltaYCita,
  TOLERANCIA_PULSACION_PX,
} from "@/lib/reenvio";
import type { ConversationDto, MessageDto, MessageMediaDto } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { SentMessageDialog } from "./sent-message-dialog";
import {useAudioNotes,AudioNoteCard} from "./audio-note";
import { AudioPlayer } from "./audio-player";
import { esNoSoportado, formatBytes, mediaLabel, NO_SOPORTADO } from "./helpers";
import { ForwardDialog } from "./forward-dialog";
import { InteractiveHistory } from "./interactive-history";
import { LinkedText } from "./linked-text";
import { QuoteBlock } from "./quote-block";
import { emojiAlElegir, reaccionDelEquipo } from "@/lib/reacciones";
import {
  BotonReaccionar,
  FilaReacciones,
  ReaccionesBurbuja,
  type AccionReaccion,
} from "./reacciones";

function StatusTicks({ status }: { status: MessageDto["status"] }) {
  const cls = "h-[13px] w-[13px]";
  if (status === "pending") return <Clock3 className={cn(cls, "text-text-4")} strokeWidth={1.7} />;
  if (status === "sent") return <Check className={cn(cls, "text-text-4")} strokeWidth={1.7} />;
  if (status === "delivered")
    return <CheckCheck className={cn(cls, "text-text-4")} strokeWidth={1.7} />;
  if (status === "read")
    return <CheckCheck className={cn(cls, "text-[#53bdeb]")} strokeWidth={1.7} />;
  return <AlertTriangle className={cn(cls, "text-destructive")} strokeWidth={1.7} />;
}

type LocationPayload = {
  latitude?: number;
  longitude?: number;
  name?: string;
  address?: string;
};

type ContactPayload = {
  name?: { formatted_name?: string; first_name?: string } | string;
  phones?: { phone?: string }[];
  phone?: string;
};

/** 008 — Previsualización del adjunto de un mensaje, por tipo. */
function MediaBlock({ media, onPlaying }: { media: MessageMediaDto; onPlaying:(active:boolean)=>void }) {
  const src = `/api/media/${media.assetId}`;

  if (media.kind === "location") {
    const loc = (media.payload ?? {}) as LocationPayload;
    const coords =
      typeof loc.latitude === "number" && typeof loc.longitude === "number"
        ? `${loc.latitude.toFixed(5)}, ${loc.longitude.toFixed(5)}`
        : null;
    return (
      <span className="flex items-start gap-1.5">
        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand" strokeWidth={1.7} />
        <span className="min-w-0">
          <span className="block font-medium">{loc.name ?? "Localização"}</span>
          {loc.address && (
            <span className="block text-[12.5px] text-text-3">{loc.address}</span>
          )}
          {coords && (
            <a
              className="text-[12.5px] text-brand-ink underline-offset-2 hover:underline"
              href={`https://maps.google.com/?q=${loc.latitude},${loc.longitude}`}
              target="_blank"
              rel="noreferrer noopener"
            >
              {coords} — abrir mapa
            </a>
          )}
        </span>
      </span>
    );
  }

  if (media.kind === "contacts") {
    const list = Array.isArray(media.payload)
      ? (media.payload as ContactPayload[])
      : [];
    return (
      <span className="flex flex-col gap-1">
        {list.length ? (
          list.map((c, i) => {
            const name =
              typeof c.name === "string"
                ? c.name
                : c.name?.formatted_name ?? c.name?.first_name ?? "Contato";
            const phone = c.phones?.[0]?.phone ?? c.phone ?? null;
            return (
              <span key={i} className="flex items-center gap-1.5">
                <UserRound className="h-4 w-4 shrink-0 text-brand" strokeWidth={1.7} />
                <span>
                  <span className="block font-medium">{name}</span>
                  {phone && (
                    <span className="block text-[12.5px] text-text-3">{phone}</span>
                  )}
                </span>
              </span>
            );
          })
        ) : (
          <span className="text-text-3">Contato compartilhado</span>
        )}
      </span>
    );
  }

  if (media.fetchStatus !== "available") {
    return (
      <span className="inline-flex items-center gap-1.5 text-text-3">
        <Paperclip className="h-3.5 w-3.5" strokeWidth={1.7} />
        {mediaLabel(media.kind)}
        {media.fetchStatus === "failed"
          ? " — conteúdo indisponível"
          : " — baixando…"}
      </span>
    );
  }

  if (media.kind === "image" || media.kind === "sticker") {
    return (
      <ImagePreview
        src={src}
        preview={media.kind==="image" && /^image\/(png|jpeg|webp)(;|$)/i.test(media.mimeType ?? "") ? src+"?preview=1" : undefined}
        alt={media.caption || mediaLabel(media.kind)}
        className="max-h-72 max-w-full rounded-md object-contain"
        allowTab
      />
    );
  }
  if (media.kind === "video") {
    return (
      <video onPlay={()=>onPlaying(true)} onPause={()=>onPlaying(false)} controls preload="metadata" className="max-h-72 max-w-full rounded-md">
        <source src={src} type={media.mimeType ?? undefined} />
      </video>
    );
  }
  if (media.kind === "audio") {
    return <AudioPlayer src={src} onPlaying={onPlaying} />;
  }
  // document
  return (
    <a
      className="flex items-center gap-2 rounded-md border border-border-strong bg-background px-2.5 py-2 hover:bg-subtle"
      href={src}
      download={media.fileName ?? undefined}
      target="_blank"
      rel="noreferrer noopener"
    >
      <FileText className="h-6 w-6 shrink-0 text-brand" strokeWidth={1.5} />
      <span className="min-w-0">
        <span className="block truncate font-medium">
          {media.fileName ?? "Documento"}
        </span>
        {media.fileSize != null && (
          <span className="block text-[12px] text-text-3">
            {formatBytes(media.fileSize)}
          </span>
        )}
      </span>
    </a>
  );
}

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86400000);
  if (d.toDateString() === today.toDateString()) return "Hoje";
  if (d.toDateString() === yesterday.toDateString()) return "Ontem";
  return d.toLocaleDateString("pt-BR", { day: "numeric", month: "long" });
}

/**
 * 050 — Una nota interna en el hilo: a lo ancho, en ámbar y con candado, para
 * que nadie la confunda con un mensaje que vio el cliente. Sin responder ni
 * reenviar.
 */
function NotaInterna({
  nota,
  onBorrar,
}: {
  nota: NotaDto;
  onBorrar?: (n: NotaDto) => Promise<string | null>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  async function confirmDelete() {
    if (!onBorrar || deleting) return;
    setDeleting(true);
    setDeleteError("");
    try {
      const error = await onBorrar(nota);
      if (error) setDeleteError(error);
      else setConfirming(false);
    } catch {
      setDeleteError("Não foi possível excluir a nota.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div
      id={mentionElementId(nota.id)}
      tabIndex={-1}
      data-nota-id={nota.id}
      className="my-2 rounded-[12px] border border-warning-soft bg-warning-tint px-3 py-2 text-[13.5px] leading-[1.45] text-foreground shadow-sm"
    >
      <div className="mb-0.5 flex items-center gap-1.5 text-[11.5px] font-semibold text-warning-text">
        <Lock className="h-3 w-3" strokeWidth={2} aria-hidden />
        <span>Nota interna</span>
        <span className="font-normal opacity-80">
          · {nota.autor?.nombre ?? "Alguém da equipe"} · {bubbleTime(nota.createdAt)}
        </span>
        {nota.puedeBorrar && onBorrar && (
          <button
            type="button"
            onClick={() => {
              setDeleteError("");
              setConfirming(true);
            }}
            aria-label="Excluir nota interna"
            title="Excluir nota"
            className="ml-auto rounded p-0.5 opacity-70 hover:bg-warning-soft hover:opacity-100"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
          </button>
        )}
      </div>
      <p className="whitespace-pre-wrap break-words">{nota.texto}</p>
      {confirming && (
        <ConfirmActionDialog
          title="Excluir nota interna?"
          icon={Trash2}
          confirmLabel="Excluir nota"
          pendingLabel="Excluindo…"
          busy={deleting}
          error={deleteError}
          onClose={() => setConfirming(false)}
          onConfirm={() => void confirmDelete()}
        >
          <p>A nota será removida da conversa para toda a equipe.</p>
          <blockquote className="mt-3 line-clamp-3 rounded-lg border border-warning-soft bg-warning-tint p-3 text-sm text-warning-text whitespace-pre-wrap break-words">
            {nota.texto}
          </blockquote>
        </ConfirmActionDialog>
      )}
    </div>
  );
}

/**
 * 059 · D6 — Los gestos táctiles de una burbuja: deslizarla hacia un lado la
 * cita y mantenerla presionada abre el menú de acciones. Con el ratón no hace
 * nada (ahí están los iconos); `touch-pan-y` deja al navegador el
 * desplazamiento vertical del hilo.
 */
function GestosBurbuja({
  onCitar,
  onMenu,
  children,
}: {
  onCitar?: () => void;
  onMenu?: () => void;
  children: React.ReactNode;
}) {
  const [dx, setDx] = useState(0);
  const dxRef = useRef(0);
  const inicio = useRef<{ x: number; y: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abrioMenu = useRef(false);
  const ultimoToque = useRef(0);

  const mover = (v: number) => {
    dxRef.current = v;
    setDx(v);
  };
  const cancelarPulsacion = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => cancelarPulsacion, []);

  return (
    <div
      // El ancho máximo de la burbuja vive aquí: un porcentaje dentro de una
      // caja que se ajusta a su contenido no limitaría nada.
      // En el teléfono la burbuja necesita casi todo el renglón: con 64% cada
      // mensaje se parte en tres líneas.
      className="relative min-w-0 max-w-[85%] touch-pan-y sm:max-w-[64%] [-webkit-touch-callout:none] [@media(hover:none)]:select-none"
      style={{
        transform: dx ? `translateX(${dx}px)` : undefined,
        transition: dx ? "none" : "transform 150ms ease-out",
      }}
      onTouchStart={(e) => {
        const t = e.touches[0];
        if (e.touches.length !== 1 || !t) return;
        ultimoToque.current = Date.now();
        inicio.current = { x: t.clientX, y: t.clientY };
        abrioMenu.current = false;
        if (onMenu) {
          timer.current = setTimeout(() => {
            abrioMenu.current = true;
            mover(0);
            navigator.vibrate?.(10);
            onMenu();
          }, PULSACION_LARGA_MS);
        }
      }}
      onTouchMove={(e) => {
        const t = e.touches[0];
        if (!inicio.current || !t) return;
        const ddx = t.clientX - inicio.current.x;
        const ddy = t.clientY - inicio.current.y;
        if (Math.hypot(ddx, ddy) > TOLERANCIA_PULSACION_PX) cancelarPulsacion();
        if (abrioMenu.current || !onCitar) return;
        mover(desplazamientoBurbuja(ddx, ddy));
      }}
      onTouchEnd={(e) => {
        cancelarPulsacion();
        // Al soltar, el navegador manda un clic al punto del dedo: tras abrir
        // el menú caería sobre él (o sobre un enlace al citar). Se anula.
        if (abrioMenu.current) e.preventDefault();
        if (inicio.current && !abrioMenu.current && onCitar && sueltaYCita(dxRef.current)) {
          e.preventDefault();
          navigator.vibrate?.(10);
          onCitar();
        }
        inicio.current = null;
        mover(0);
      }}
      onTouchCancel={() => {
        cancelarPulsacion();
        inicio.current = null;
        mover(0);
      }}
      // Mantener presionado abre nuestro menú, no el del navegador.
      onContextMenu={(e) => {
        if (onMenu && Date.now() - ultimoToque.current < 1500) e.preventDefault();
      }}
    >
      {children}
      {dx !== 0 && (
        <span
          aria-hidden
          className={cn(
            "absolute top-1/2 -translate-y-1/2 rounded-full bg-secondary p-1.5 text-text-2",
            dx > 0 ? "-left-9" : "-right-9"
          )}
          style={{ opacity: Math.min(1, Math.abs(dx) / DESLIZAR_PARA_CITAR_PX) }}
        >
          <Reply className="h-4 w-4" strokeWidth={1.7} />
        </span>
      )}
    </div>
  );
}


/**
 * 054 — Un evento en el hilo (cambio de etapa, traspaso a una persona): una
 * línea discreta y centrada, no una burbuja. No se responde ni se reenvía.
 */
function EventoHilo({ evento }: { evento: EventoHiloDto }) {
  const Icono =
    evento.tipo === "etapa" ? ArrowRightLeft : evento.tipo === "vuelta" ? Bot : UserRoundCheck;
  return (
    <div data-evento-id={evento.id} className="my-2 flex justify-center px-2">
      <span className="inline-flex max-w-full items-center gap-1.5 rounded-2xl border border-border bg-background/80 px-3 py-1 text-center text-[11.5px] text-text-2 shadow-sm">
        <Icono className="h-3.5 w-3.5 shrink-0 text-text-3" strokeWidth={1.8} aria-hidden />
        <span className="min-w-0 break-words">{evento.texto}</span>
        <span className="shrink-0 font-mono text-[10px] text-text-3">{bubbleTime(evento.createdAt)}</span>
      </span>
    </div>
  );
}

/** 050 · 054 — Lo que se intercala por hora entre los mensajes. */
type Intercalado =
  | ({ clase: "nota" } & NotaDto)
  | ({ clase: "evento" } & EventoHiloDto);

function bubbleTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function MessageThread({
  emailSource,
  ticketConversation,
  onTicketDraft,
  whatsapp = false,
  groupNames,
  onSentChanged,
  senderLabels,
  messages,
  firstUnread = null,
  contactName,
  onReply,
  conversations = [],
  onForwarded,
  notas = [],
  onBorrarNota,
  eventos = [],
  onReact,
  reaccionBloqueada = null,
  onAskPlainText,
  irA = null,
}: {
  /** 079 — Mensaje al que saltar (buscador de la Bandeja). `nonce` distingue dos saltos al mismo. */
  irA?: { messageId: string; nonce: number } | null;
  emailSource?: {accountId:string;thread:string;proof:string};
  whatsapp?: boolean;
  groupNames?: ReadonlyMap<string, string>;
  ticketConversation?: string;
  onTicketDraft?: (text: string) => void;
  messages: MessageDto[];
  firstUnread?: string | null;
  onSentChanged?: (m: MessageDto) => void;
  senderLabels?: Record<string, string | undefined>;
  /**
   * 074 — Escribe en la caja «¿Me lo puedes mandar en texto?» (sin enviarlo).
   * Presente solo si se puede escribir texto libre (ventana abierta).
   */
  onAskPlainText?: () => void;
  /** 039: quién firma las citas del cliente. */
  contactName: string;
  /** 039: presente solo si el canal permite responder citando. */
  onReply?: (m: MessageDto) => void;
  /** 042 — Destinos posibles del reenvío; sin `onForwarded` no se ofrece. */
  conversations?: ConversationDto[];
  onForwarded?: () => void;
  /** 050 — Notas internas de la conversación, intercaladas por hora. */
  notas?: NotaDto[];
  onBorrarNota?: (n: NotaDto) => Promise<string | null>;
  /** 054 — Cambios de etapa y traspaso, intercalados por hora. */
  eventos?: EventoHiloDto[];
  /**
   * 072 — Reaccionar como equipo (`""` quita). Devuelve el motivo si falló.
   * Ausente si el canal no permite reaccionar desde aquí.
   */
  onReact?: (m: MessageDto, emoji: string) => Promise<string | null>;
  /** 072 — Por qué no se puede reaccionar ahora (ventana cerrada), o null. */
  reaccionBloqueada?: string | null;
}) {
  const audioNotes=useAudioNotes(messages);
  const focusedNote=useMentionNote();

  const tasks = useContext(TasksModuleContext);
  const router = useRouter();
  const [forwarding, setForwarding] = useState<MessageDto | null>(null);
  // 059 · D6 — El mensaje cuyo menú (mantener presionado) está abierto.
  const [change, setChange] = useState<{ message: MessageDto; editing: boolean } | null>(null);
  const [menuDe, setMenuDe] = useState<MessageDto | null>(null);
  const [ticketMessage, setTicketMessage] = useState<MessageDto | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [resaltado, setResaltado] = useState<string | null>(null);
  const resaltadoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 072 — Si la reacción no sale (Meta, ventana), el motivo va en el aviso.
  const reaccionar = (m: MessageDto, emoji: string) => {
    void onReact?.(m, emoji).then((error) => {
      if (error) setNotice(error);
    });
  };
  /** 072 — La reacción de un mensaje, o undefined si no se le puede reaccionar. */
  const accionReaccion = (m: MessageDto): AccionReaccion | undefined => {
    if (!onReact || !m.reactable) return undefined;
    const actual = reaccionDelEquipo(m.reactions);
    return {
      actual,
      bloqueo: reaccionBloqueada,
      onReact: (emoji) => reaccionar(m, emojiAlElegir(actual, emoji)),
    };
  };

  const reparto=useMemo(()=>intercalarNotas<Intercalado>(messages,[
    ...notas.map(n=>({clase:"nota" as const,...n})),
    ...eventos.map(e=>({clase:"evento" as const,...e})),
  ]),[messages,notas,eventos]);
  // Se a mensagem 81 chegar durante a leitura, trocar alturas reais por
  // estimativas deslocaria a linha visível. Ativar a janela ao voltar ao fim.
  const [readingShort, setReadingShort] = useState(false);
  const long=messages.length>80 && !readingShort;
  const [playing,setPlaying]=useState<string[]>([]);
  const keepPlaying=useCallback((range:Range)=>{
    const indexes=defaultRangeExtractor(range);
    if(!playing.length)return indexes;
    for(const id of playing){
      const i=messages.findIndex(m=>m.id===id);
      if(i>=0 && !indexes.includes(i))indexes.push(i);
    }
    return indexes.sort((a,b)=>a-b);
  },[playing,messages]);
  const windowed=useVirtualizer<HTMLDivElement,HTMLDivElement>({
    enabled:long, count:messages.length, getScrollElement:()=>scrollRef.current,
    getItemKey:useCallback((index:number)=>messages[index]!.id,[messages]),
    estimateSize:()=>78, overscan:6, gap:3, rangeExtractor:keepPlaying,
    useFlushSync:false, anchorTo:"end",
  });
  const visible=long?windowed.getVirtualItems():null;
  const unreadIndex = useMemo(() => firstUnread ? messages.findIndex(m => m.id === firstUnread) : -1,
    [messages, firstUnread]);
  const { scroll: scrollRef, content: contenidoRef, marker, release, onScroll } =
    useThreadPosition(windowed, firstUnread, unreadIndex);
  const noteIndex=useMemo(()=>focusedNote ? reparto.antes.findIndex(group=>
    group.some(item=>item.clase==="nota" && item.id===focusedNote)) : -1,[focusedNote,reparto]);
  const noteMounted=!long || noteIndex<0 || Boolean(visible?.some(row=>row.index===noteIndex));
  const hasFocusedNote = Boolean(focusedNote && notas.some(note=>note.id===focusedNote));
  useMentionFocus(focusedNote,noteMounted && hasFocusedNote);

  // 039: el clic en una cita lleva al original y lo resalta un momento.
  const irAlCitado = useCallback((id: string) => {
    release();
    anclaRef.current = null;
    const el = scrollRef.current?.querySelector<HTMLElement>(
      `[data-message-id="${CSS.escape(id)}"]`
    );
    if(!el && long){
      const index=messages.findIndex(m=>m.id===id);
      if(index<0)return;
      windowed.scrollToIndex(index,{align:"center"});
    } else if(el)el.scrollIntoView({block:"center",behavior:"smooth"});
    else return;
    setResaltado(id);
    if (resaltadoTimer.current) clearTimeout(resaltadoTimer.current);
    resaltadoTimer.current = setTimeout(() => setResaltado(null), 1600);
  }, [long,messages,windowed,release,scrollRef]);

  useEffect(
    () => () => {
      if (resaltadoTimer.current) clearTimeout(resaltadoTimer.current);
    },
    []
  );

  // 079 — Saltar al mensaje que eligió el buscador. Espera a que el hilo lo
  // traiga y deja un ancla: cargar notas o eventos no regresa al fondo; un
  // mensaje nuevo, sí.
  const anclaRef = useRef<{ messageId: string; largo: number } | null>(null);
  const saltoHecho = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (!irA || saltoHecho.current === irA.nonce) return;
    if (!messages.some((m) => m.id === irA.messageId)) return;
    saltoHecho.current = irA.nonce;
    anclaRef.current = { messageId: irA.messageId, largo: messages.length };
    setResaltado(irA.messageId);
    if (resaltadoTimer.current) clearTimeout(resaltadoTimer.current);
    resaltadoTimer.current = setTimeout(() => setResaltado(null), 2500);
  }, [irA, messages]);

  const noteJump=useRef("");
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if(!focusedNote)noteJump.current="";
    if (hasFocusedNote && noteJump.current !== focusedNote) {
      noteJump.current=focusedNote;
      release();
      if (long && noteIndex >= 0) windowed.scrollToIndex(noteIndex,{align:"center"});
      return;
    }
    const ancla = anclaRef.current;
    if (ancla && messages.length <= ancla.largo) {
      release();
      if(long){
        const index=messages.findIndex(m=>m.id===ancla.messageId);
        if(index>=0){
          windowed.scrollToIndex(index,{align:"center"});
          return;
        }
      }
      const destino = el.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(ancla.messageId)}"]`);
      if (destino) {
        el.scrollTop +=
          destino.getBoundingClientRect().top -
          el.getBoundingClientRect().top -
          el.clientHeight / 2 +
          destino.offsetHeight / 2;
        return;
      }
    }
    anclaRef.current = null;
  }, [messages, notas.length, eventos.length, notice, irA?.nonce, long, windowed, focusedNote, noteIndex, hasFocusedNote, release, scrollRef]);

  const takeControl = () => {
    anclaRef.current = null;
    release();
  };

  return (
    <div
      ref={scrollRef}
      data-thread-scroll=""
      style={long?{overflowAnchor:"none"}:undefined}
      onScroll={() => {
        const position = onScroll();
        if (!long && position) setReadingShort(position === "manual");
      }}
      onWheel={e => {
        const el = e.currentTarget;
        if (e.deltaY < 0 || el.scrollHeight - el.scrollTop - el.clientHeight > 1) takeControl();
      }}
      onTouchMove={takeControl}
      onKeyDown={e => {
        if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"].includes(e.key)) takeControl();
      }}
      className="flex flex-1 flex-col overflow-y-auto px-3 py-5 sm:px-[6%]"
    >
      <div ref={contenidoRef} className="flex shrink-0 flex-col gap-[3px]">
      {forwarding && (
        <ForwardDialog
          message={forwarding}
          conversations={conversations}
          onClose={() => setForwarding(null)}
          onSent={(name) => {
            setNotice(`${nombreReenvio(forwarding).hecho} a ${name}`);
            setForwarding(null);
            onForwarded?.();
          }}
        />
      )}
      {change && <SentMessageDialog message={change.message} editing={change.editing} onClose={() => setChange(null)} onSaved={() => {
        onSentChanged?.(change.message);
        setChange(null);
      }} />}
      {ticketConversation && ticketMessage && <TicketDialog conversationId={ticketConversation} message={ticketMessage}
        onClose={() => setTicketMessage(null)} onDraft={onTicketDraft}/>}
      {menuDe && (
        <MenuMensaje
          message={menuDe}
          onTicket={ticketConversation && menuDe.direction === "in" ? () => setTicketMessage(menuDe) : undefined}
          onTask={tasks ? () => {
            const origem = emailSource ? JSON.stringify([emailSource.accountId,emailSource.thread,emailSource.proof,menuDe.id]) : menuDe.id;
            try {
              sessionStorage.setItem("crm:task-message-draft", JSON.stringify({id:origem,text:(menuDe.text ?? "").slice(0,16000)}));
            } catch { /* O vínculo também funciona com armazenamento local desabilitado. */ }
            const params = new URLSearchParams({nova:"1", tipo:emailSource?"emailMessage":"message", origem, titulo:"Retornar contato de " + contactName});
            router.push("/tarefas?" + params);
          } : undefined}
          onEdit={onSentChanged && menuDe.sentActions?.edit ? () => setChange({ message: menuDe, editing: true }) : undefined}
          onRemove={onSentChanged && menuDe.sentActions?.remove ? () => setChange({ message: menuDe, editing: false }) : undefined}
          onClose={() => setMenuDe(null)}
          onReply={onReply && menuDe.quotable ? () => onReply(menuDe) : undefined}
          onForward={
            onForwarded && claseReenvio(menuDe)
              ? () => {
                  setNotice(null);
                  setForwarding(menuDe);
                }
              : undefined
          }
          onCopied={(ok) => setNotice(ok ? "Texto copiado" : "Não foi possível copiar o texto")}
          reaccion={accionReaccion(menuDe)}
        />
      )}
      {(() => {
        // 050 · 054 — Qué notas y eventos van antes de cada mensaje (y
        // cuáles al final), con la misma regla de hora.
        const pintar = (x: Intercalado) =>
          x.clase === "nota" ? (
            <NotaInterna key={`n-${x.id}`} nota={x} onBorrar={onBorrarNota} />
          ) : (
            <EventoHilo key={`e-${x.id}`} evento={x} />
          );
        return (
          <>
      <div className={long?"relative shrink-0":"contents"} style={long?{height:windowed.getTotalSize()}:undefined}>
      {(visible ?? messages).map((_,position) => {
        const row=visible?.[position];
        const i=row?.index ?? position;
        const m=messages[i]!;
        const prev = messages[i - 1];
        const newDay =
          !prev ||
          new Date(prev.createdAt).toDateString() !==
            new Date(m.createdAt).toDateString();
        const grouped =
          !newDay && prev !== undefined && prev.direction === m.direction;
        const out = m.direction === "out";
        // 059 — Qué acciones tiene esta burbuja.
        const puedeCitar = Boolean(onReply && m.quotable);
        const puedeReenviar = Boolean(onForwarded && claseReenvio(m));
        const textoCopiable = displayGroupText(m.media ? m.media.caption : m.text, groupNames);
        const groupSender = m.groupSenderIds?.map(id => groupNames?.get(mentionNumber(id))).find(Boolean) ?? m.groupSenderName;
        const reaccion = accionReaccion(m);
        const canChange = Boolean(onSentChanged && m.sentActions?.remove);
        const tieneMenu = tasks || (!out && ticketConversation) || canChange ||
          puedeCitar || puedeReenviar || Boolean(textoCopiable) || Boolean(reaccion);

        return (
          <div key={m.id} data-index={row?.index} ref={row?windowed.measureElement:undefined}
            style={row?{position:"absolute",top:row.start,width:"100%",display:"flow-root"}:undefined}>
            {reparto.antes[i]!.map(pintar)}
            {newDay && (
              <div className="my-3 flex justify-center">
                <span className="kicker rounded-full border border-border-strong bg-background px-3 py-1 text-text-2 shadow-sm">
                  {dayLabel(m.createdAt)}
                </span>
              </div>
            )}
            {i === unreadIndex && (
              <div ref={marker} data-unread-start={m.id} role="separator" aria-label="Mensagens não lidas"
                className="my-3 flex items-center gap-3 text-xs font-semibold text-primary">
                <span className="h-px flex-1 bg-primary/30" />
                <span className="rounded-full border border-primary/25 bg-background px-3 py-1 shadow-sm">Mensagens não lidas</span>
                <span className="h-px flex-1 bg-primary/30" />
              </div>
            )}
            <div
              className={cn(
                "group flex items-center gap-1",
                out ? "flex-row-reverse" : "flex-row",
                grouped ? "mt-[3px]" : "mt-2.5"
              )}
            >
              <GestosBurbuja
                onCitar={puedeCitar ? () => onReply!(m) : undefined}
                onMenu={tieneMenu ? () => setMenuDe(m) : undefined}
              >
              <div
                data-message-id={m.id}
                className={cn(
                  // 061 · D4 — El cliente en la burbuja neutra, la respuesta en
                  // verde. `burbuja-in` / `burbuja-out` redeclaran los
                  // neutros adentro (hora, cita, enlaces) para que se lean.
                  // `flow-root` contiene la hora (un float): desde la 059 la
                  // burbuja va envuelta y ya no es un elemento flex que lo haga.
                  "flow-root rounded-[18px] border px-3.5 pb-1.5 pt-2 text-[13.5px] leading-[1.45] shadow-sm",
                  out
                    ? "burbuja-out border-bubble-out-border bg-bubble-out"
                    : "burbuja-in border-bubble-in-border bg-bubble-in",
                  (!grouped || m.interactivePreview?.type === "buttons") && (out ? "rounded-tr-[5px]" : "rounded-tl-[5px]"),
                  resaltado === m.id && "ring-2 ring-brand"
                )}
              >
                {groupSender && !out && <span className="mb-1 block break-words text-xs font-semibold text-brand-ink">{groupSender}</span>}
                {out && !emailSource && <MessageAuthor message={m}/>}
                {senderLabels?.[m.id] && <span className="mb-0.5 block break-all text-[11px] text-text-3">{senderLabels[m.id]}</span>}
                {m.replyTo && (
                  <QuoteBlock
                    cita={m.replyTo}
                    contactName={contactName}
                    onJump={irAlCitado}
                    className="mb-1.5"
                  />
                )}
                {m.type === "revoked" ? <span className="italic text-text-3">Mensagem apagada</span> : m.interactivePreview ? <InteractiveHistory preview={m.interactivePreview} /> : m.media ? (
                  <span className="block">
                    <MediaBlock media={m.media} onPlaying={active=>setPlaying(prev=>
                      active ? prev.includes(m.id)?prev:[...prev,m.id] : prev.filter(id=>id!==m.id))} />
                    {m.media.caption && (
                      <span className="mt-1 block whitespace-pre-wrap break-words">
                        <LinkedText text={displayGroupText(m.media.caption, groupNames)} whatsapp={whatsapp} />
                      </span>
                    )}
                  </span>
                ) : m.type === "text" || m.type === "template" || m.type === "feedback_invite" ? (
                  <span className="whitespace-pre-wrap break-words">
                    <LinkedText text={displayGroupText(m.text, groupNames)} whatsapp={whatsapp} />
                  </span>
                ) : esNoSoportado(m) ? (
                  // 074 — Llegó, pero la plataforma no manda su contenido (o
                  // no se guarda a propósito: puede traer datos del cliente).
                  <span className="block" data-no-soportado>
                    <span className="inline-flex items-start gap-1.5 text-text-2">
                      <AlertTriangle
                        className="mt-[2px] h-3.5 w-3.5 shrink-0 text-text-3"
                        strokeWidth={1.7}
                      />
                      {NO_SOPORTADO}
                    </span>
                    {!out && onAskPlainText && (
                      <button
                        type="button"
                        onClick={onAskPlainText}
                        className="mt-1.5 flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-xs text-brand-ink hover:bg-subtle"
                      >
                        <Reply className="h-3.5 w-3.5" strokeWidth={1.7} /> Pedir por escrito
                      </button>
                    )}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-text-3">
                    <Paperclip className="h-3.5 w-3.5" strokeWidth={1.7} />
                    {mediaLabel(m.type)}
                    {m.text ? ` — ${m.text}` : ""}
                  </span>
                )}
                <span className="float-right ml-2 mt-1 flex items-center gap-1">
                  {m.aiGenerated && (
                    <span
                      className="inline-flex items-center gap-0.5 text-[10px] font-medium text-brand-ink"
                      title="Resposta gerada por IA"
                    >
                      <Sparkles className="h-3 w-3" strokeWidth={1.7} /> IA
                    </span>
                  )}
                  {m.origin === "manual" && (
                    <span
                      className="inline-flex items-center gap-0.5 text-[10px] font-medium text-text-3"
                      title="Enviada manualmente pelo WhatsApp Business"
                    >
                      <Smartphone className="h-3 w-3" strokeWidth={1.7} /> Celular
                    </span>
                  )}
                  {m.editedAt && (
                    <span
                      className="text-[10px] italic text-text-3"
                      title={`Editada às ${bubbleTime(m.editedAt)}`}
                      data-editado
                    >
                      Editada
                    </span>
                  )}
                  <span className="font-mono text-[10px] tracking-[0.04em] text-text-3">
                    {bubbleTime(m.createdAt)}
                  </span>
                  {out && <StatusTicks status={m.status} />}
                </span>
                {m.aiGenerated && m.agentTrace && <details className="clear-both mt-1 text-xs text-text-3"><summary className="cursor-pointer">Detalhes da IA</summary><p>Agente: {m.agentTrace.agent}</p><p>Modelo: {m.agentTrace.model}</p><p>Versão do perfil: {m.agentTrace.profile}</p><SourceEvidence turn={m.agentTrace.turn} /></details>}
                {m.editedAt && (
                  // 074 — Lo que decía la primera vez: lo que el equipo pudo
                  // haber leído y contestado.
                  <details className="clear-both mt-1 text-[11.5px] leading-snug text-text-3" data-original>
                    <summary className="cursor-pointer select-none hover:text-text-2">
                      Ver original
                    </summary>
                    <p className="mt-1 whitespace-pre-wrap break-words border-l-2 border-border pl-2">
                      {m.originalText || "(sem texto)"}
                    </p>
                  </details>
                )}
                {out && m.status === "pending" && m.error && (
                  <p role="status" className="mt-1.5 flex items-start gap-1.5 rounded-md bg-warning-tint px-2 py-1.5 text-xs leading-snug text-warning-text">
                    <Clock3 aria-hidden className="mt-px h-3.5 w-3.5 shrink-0" />
                    <span><strong>Confirmação pendente.</strong> {m.error}</span>
                  </p>
                )}
                {out && m.status === "failed" && (
                  // El triángulo solo decía "algo falló". El motivo lo manda
                  // Meta y lo guardábamos sin enseñarlo nunca.
                  <p className="mt-1.5 flex items-start gap-1.5 rounded-md border border-danger-soft bg-danger-tint px-2 py-1.5 text-[11.5px] leading-snug text-danger-text">
                    <AlertTriangle
                      className="mt-[1px] h-3.5 w-3.5 shrink-0"
                      strokeWidth={1.8}
                    />
                    <span>
                      <span className="font-semibold">Falha na entrega.</span>{" "}
                      {m.error ?? "A Meta não informou o motivo."}
                    </span>
                  </p>
                )}
              </div>
              {/* 072 — Las reacciones, pegadas bajo la burbuja. */}
              <ReaccionesBurbuja
                messageId={m.id}
                reacciones={m.reactions ?? []}
                out={out}
                onQuitar={
                  reaccion && !reaccionBloqueada && reaccion.actual
                    ? () => reaccionar(m, "")
                    : undefined
                }
              />
              </GestosBurbuja>
              {/* 059 · D5 — Con ratón, dos iconos al pasar por la burbuja. En
                  una pantalla táctil no se pintan: ahí se desliza o se
                  mantiene presionado (D6). */}
              {(tasks || (!out && ticketConversation) || canChange || puedeCitar || puedeReenviar || reaccion) && (
                <span
                  className={cn(
                    "hidden shrink-0 items-center [@media(hover:hover)]:flex",
                    out ? "flex-row-reverse" : "flex-row"
                  )}
                >
                  {(tasks || (!out && ticketConversation) || canChange) && (
                    <button type="button" aria-label="Mais ações da mensagem" title="Mais ações da mensagem" className={ICONO_ACCION} onClick={() => setMenuDe(m)}>
                      <MoreHorizontal className="h-4 w-4" />
                    </button>
                  )}
                  {reaccion && (
                    <BotonReaccionar
                      messageId={m.id}
                      out={out}
                      reaccion={reaccion}
                      className={ICONO_ACCION}
                    />
                  )}
                  {puedeCitar && (
                    <button
                      type="button"
                      onClick={() => onReply!(m)}
                      aria-label="Responder"
                      title="Responder"
                      className={ICONO_ACCION}
                    >
                      <Reply className="h-4 w-4" strokeWidth={1.7} />
                    </button>
                  )}
                  {puedeReenviar && (
                    // Aunque la descarga haya fallado: el servidor la reintenta (042 · D4).
                    <button
                      type="button"
                      onClick={() => {
                        setNotice(null);
                        setForwarding(m);
                      }}
                      aria-label="Encaminhar"
                      title="Encaminhar"
                      className={ICONO_ACCION}
                    >
                      <Forward className="h-4 w-4" strokeWidth={1.7} />
                    </button>
                  )}
                </span>
              )}
            </div>
            {!out && m.type!=="revoked" && audioNotes?.[m.id] && <AudioNoteCard note={audioNotes[m.id]!}/>}
          </div>
        );
      })}
      </div>
      {reparto.alFinal.map(pintar)}
          </>
        );
      })()}
      {notice && (
        <p
          role="status"
          className="mt-2 self-center rounded-full border border-border-strong bg-background px-3 py-1 text-xs text-text-2 shadow-sm"
        >
          {notice}
        </p>
      )}
      </div>
    </div>
  );
}

const ICONO_ACCION =
  "rounded-full p-1.5 text-text-3 opacity-0 transition-opacity hover:bg-secondary hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100";

/**
 * 059 · D6 — El menú de una burbuja al mantenerla presionada, abajo de la
 * pantalla: responder, reenviar y copiar el texto, según aplique. 072: arriba,
 * la fila de reacciones, como en WhatsApp.
 */
function MenuMensaje({
  onTicket,
  onTask,
  message,
  onClose,
  onReply,
  onForward,
  onEdit,
  onRemove,
  onCopied,
  reaccion,
}: {
  message: MessageDto;
  onClose: () => void;
  onReply?: () => void;
  onForward?: () => void;
  onTask?: () => void;
  onTicket?: () => void;
  onEdit?: () => void;
  onRemove?: () => void;
  onCopied: (ok: boolean) => void;
  reaccion?: AccionReaccion;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const anchor = document.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(message.id)}"]`);
    const el = panel.current;
    if (!anchor || !el) return;
    const position = () => {
      const r = anchor.getBoundingClientRect();
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const left = message.direction === "out" ? r.right - w : r.left;
      const below = r.bottom + 4;
      const top = below + h <= window.innerHeight - 8 ? below : r.top - h - 4;
      el.style.left = Math.max(8, Math.min(left, window.innerWidth - w - 8)) + "px";
      el.style.top = Math.max(8, Math.min(top, window.innerHeight - h - 8)) + "px";
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(el);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [message.id, message.direction]);
  const texto = message.media ? message.media.caption : message.text;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const item = (label: string, Icono: typeof Reply, accion: () => void) => (
    <button
      type="button"
      role="menuitem"
      onClick={() => {
        onClose();
        accion();
      }}
      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-subtle"
    >
      <Icono className="h-5 w-5 text-text-2" strokeWidth={1.7} />
      {label}
    </button>
  );

  async function copiar(t: string) {
    try {
      await navigator.clipboard.writeText(t);
      onCopied(true);
    } catch {
      onCopied(false);
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-50" onClick={onClose}>
      <div
        ref={panel}
        role="menu"
        aria-label="Ações da mensagem"
        className="fixed w-[min(18rem,calc(100vw-1rem))] max-h-[calc(100dvh-1rem)] overflow-y-auto rounded-xl border bg-card p-1.5 text-card-foreground shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {reaccion && (
          <div className="border-b border-border px-1 pb-2 pt-1">
            <FilaReacciones reaccion={reaccion} onElegido={onClose} />
          </div>
        )}
        {onTask && item("Criar tarefa", ListTodo, onTask)}
        {onTicket && item("Converter em ticket", Ticket, onTicket)}
        {onEdit && item("Editar mensagem", Pencil, onEdit)}
        {onRemove && item("Apagar para todos", Trash2, onRemove)}
        {onReply && item("Responder", Reply, onReply)}
        {onForward && item("Encaminhar", Forward, onForward)}
        {texto && item("Copiar texto", Copy, () => void copiar(texto))}
      </div>
    </div>, document.body
  );
}
