"use client";
import { ImagePreview } from "./image-preview";
import { ReplySignature } from "./reply-signature";
import { WhatsAppFormatToolbar } from "@/components/ui/whatsapp-textarea";
import { Button } from "@/components/ui/button";
import { groupMentionPayload, groupMentionToken, mentionNumber, type GroupMention, type GroupParticipant } from "@/lib/whatsapp-group-mentions";
import { filterGroupParticipants, type useGroupParticipants } from "./group-mentions";
import { chatSurface, chatTool } from "./chat-layout";

import { atajoBandeja } from "@/lib/atajos";
import { hayDialogoAbierto } from "@/components/atajos-globales";
import {
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
} from "react";
import {
  AtSign,
  Bookmark,
  Clock3,
  FileText,
  Lock,
  MessageSquare,
  Mic,
  SendHorizontal,
  Type,
  X,
} from "lucide-react";
import type { ConversationDto, MessageDto, TemplateDto } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CHANNEL_LABEL } from "@/lib/channels";
import {
  citaDe,
  formatBytes,
  formatRemaining,
  formatRemainingLong,
} from "./helpers";
import { QuoteBlock } from "./quote-block";
import { ChatAgenda } from "./chat-agenda";
import { ConversationCopilot } from "./conversation-copilot";
import { ScheduledNotes } from "./scheduled-notes";
import { ComposerActions, type CommercialActions } from "./composer-actions";
import { UazapiInteractive } from "./uazapi-interactive";
import { TemplateSender } from "./template-sender";
import { validarAdjunto } from "@/lib/imagen-adjunta";
import { EmojiPicker } from "./emoji-picker";
import { insertAtSelection } from "@/lib/emojis";
import { mentionBody, MentionPicker, type MentionPerson } from "@/components/mentions/picker";
import { NOTA_MAX } from "@/lib/notas";
import actions from "./reply-actions.module.css";
import {ManualVoice} from "./manual-voice"
import { VoiceRecorder, type NotaGrabada } from "./voice-recorder";
import { QuickReplyMenu } from "./quick-reply-menu";
import { draftTooLong, foodCommand, hasSelection, mergeDraft, productCommand, removeSelection, type ShopEditor } from "./shop-draft";
import { foodButtonDraft } from "./food-draft";
import { ShopDraftPreview } from "./shop-products";
import { guardarBorrador, leerBorrador } from "@/lib/borradores";
import {
  aplicarRespuesta,
  filtrarRespuestas,
  rellenarVariables,
  tokenRapido,
  type RespuestaRapida,
} from "@/lib/respuestas-rapidas";

const editorFrame = "crm-mobile-editor relative mx-2 mb-2 mt-2 rounded-2xl border px-2.5 pb-2 pt-1 shadow-sm sm:mx-3.5 sm:mb-3.5";
const editorInput = "block min-h-11 max-h-[120px] w-full resize-none bg-transparent px-1 text-sm leading-relaxed outline-none placeholder:text-text-3";
const editorFooter = "flex items-center justify-between gap-1";
const editorAction = "ml-auto inline-flex h-9 shrink-0 items-center gap-2 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-40";

function growEditor(element?: HTMLTextAreaElement | null) {
  if (!element) return;
  element.style.height = "auto";
  element.style.height = `${Math.min(element.scrollHeight,120)}px`;
}

export function Composer({
  conversation, dealContext, agenda=false, copilotEnabled = false,
  shop,
  commercialActions,
  onSend,
  groupDirectory,
  canSign,
  onSent,
  replyTo = null,
  onReplyChange,
  children,
  onNota,
  draft = null,
  noteRequest = null,
}: {
  /**
   * 074 — Texto sugerido que se escribe en la caja (no se envía): la persona
   * lo revisa y lo manda. `nonce` permite pedir el mismo texto otra vez.
   */
  draft?: { text: string; nonce: number; append?:boolean } | null;
  noteRequest?: { conversationId: string } | null;
  conversation: ConversationDto;
  agenda?:boolean;
  copilotEnabled?: boolean;
  dealContext?:{id:string;title:string};
  shop?: ShopEditor;
  commercialActions?: CommercialActions;
  onSend: (text: string, replyTo: MessageDto | null, mentions?: GroupMention[], shopShareId?: string) => Promise<string | null>;
  groupDirectory?: ReturnType<typeof useGroupParticipants>;
  onSent: () => void;
  canSign?: boolean;
  /** 039: el mensaje al que se está respondiendo citando, si hay. */
  replyTo?: MessageDto | null;
  onReplyChange?: (m: MessageDto | null) => void;
  /** 043 — El hilo: la zona donde se suelta un archivo es la conversación entera. */
  children?: ReactNode;
  /**
   * 050 — Guardar una nota interna (solo la ve el equipo). Con ella aparecen
   * las pestañas «Responder | Nota interna», también con la ventana cerrada.
   * Devuelve el error a mostrar, o `null`.
   */
  onNota?: (texto: string, mentions: string[]) => Promise<string | null>;
}) {
  // 051 — Lo que quedó escrito en esta conversación vuelve al regresar a ella.
  const [text, setText] = useState(() => leerBorrador("responder", conversation.id));
  const [sending, setSending] = useState(false);
  const [savingSignature, setSavingSignature] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [templates, setTemplates] = useState<TemplateDto[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState<string | null>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const formattingId = useId();
  const [formattingOpen, setFormattingOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const mentionListId = useId();
  const [mentionToken, setMentionToken] = useState<ReturnType<typeof groupMentionToken>>(null);
  const [mentionedPeople, setMentionedPeople] = useState<GroupMention[]>([]);
  const [activeMention, setActiveMention] = useState(0);
  const mentionMenu = Boolean(groupDirectory && mentionToken && !file);
  const mentionOptions = mentionMenu ? filterGroupParticipants(groupDirectory?.people ?? [], mentionToken?.query ?? "") : [];

  function checkMention(editor: HTMLTextAreaElement) {
    if (!groupDirectory || file) return;
    const token = editor.selectionStart === editor.selectionEnd ? groupMentionToken(editor.value, editor.selectionStart) : null;
    setMentionToken(token && !mentionedPeople.some(person => token.query.trimStart().startsWith(person.label + " ")) ? token : null);
    setActiveMention(0);
  }

  function chooseMention(person: GroupParticipant) {
    if (!mentionToken) return;
    const name = (person.name ?? "Participante").replaceAll("@", "").trim() || "Participante";
    const duplicate = !person.name || groupDirectory?.people?.some(other => other.id !== person.id && other.name === person.name);
    const label = duplicate ? name + " · " + mentionNumber(person.id).slice(-6) : name;
    const inserted = "@" + label + " ";
    const updated = text.slice(0, mentionToken.start) + inserted + text.slice(mentionToken.end);
    if (updated.length > 4096) return;
    const caret = mentionToken.start + inserted.length;
    setMentionedPeople(current => [...current.filter(picked => picked.id !== person.id), { id: person.id, label }]);
    setMentionToken(null);
    setText(updated);
    requestAnimationFrame(() => {
      taRef.current?.focus();
      taRef.current?.setSelectionRange(caret, caret);
      growEditor(taRef.current);
    });
  }
  // 042 — `sending` tarda un render en verse; esto corta el doble envío ya.
  const mediaSending = useRef(false);
  // 041 — Dónde dejar el cursor cuando el texto con el emoji ya se pintó.
  const emojiCaret = useRef<number | null>(null);
  // 043 — Entrar y salir de los hijos dispara dragenter/dragleave en cascada:
  // se cuenta la profundidad para que el indicador no parpadee.
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);
  // 044 — La grabadora ocupa el lugar de la caja mientras está abierta.
  const [grabando, setGrabando] = useState(false);
  // 049 — Respuestas rápidas: la lista de la organización (null = sin cargar),
  // el `/atajo` que se está escribiendo y la opción resaltada. `cerradoEn`
  // guarda dónde empezaba el token que se cerró con Escape: no vuelve a abrir
  // hasta que se escriba otra `/`.
  const [respuestas, setRespuestas] = useState<RespuestaRapida[] | null>(null);
  const [puedeEditarRespuestas, setPuedeEditarRespuestas] = useState(false);
  const [token, setToken] = useState<{ inicio: number; consulta: string } | null>(null);
  const [activa, setActiva] = useState(0);
  const [atalhosAbertos, setAtalhosAbertos] = useState(false);
  const [cerradoEn, setCerradoEn] = useState<number | null>(null);
  // 050 — Responder al cliente o anotar para el equipo.
  const [modo, setModo] = useState<"responder" | "nota">("responder");
  const notaRef = useRef<HTMLTextAreaElement>(null);
  const composerId = useId();
  const tabsRef = useRef<HTMLDivElement>(null);
  // 055 · D3 — Alt+R escribe una respuesta y Alt+N una nota interna, también
  // con el foco en la caja. Con un diálogo abierto no actúan.
  const hayNotas = Boolean(onNota);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const atajo = atajoBandeja(e);
      if (atajo !== "responder" && atajo !== "nota") return;
      if (hayDialogoAbierto()) return;
      if (atajo === "nota" && !hayNotas) return;
      e.preventDefault();
      setModo(atajo === "nota" ? "nota" : "responder");
      setError(null);
      // Tras pintar la otra pestaña: el foco va a su caja.
      requestAnimationFrame(() => (atajo === "nota" ? notaRef : taRef).current?.focus());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hayNotas]);
  const focusedNoteRequest = useRef<typeof noteRequest>(null);
  useEffect(() => {
    if (!noteRequest || !hayNotas || focusedNoteRequest.current === noteRequest) return;
    if (modo !== "nota") {
      setModo("nota");
      setError(null);
      setAtalhosAbertos(false);
      return;
    }
    if (!notaRef.current) return;
    focusedNoteRequest.current = noteRequest;
    notaRef.current.focus();
  }, [noteRequest, hayNotas, modo]);
  const [nota, setNota] = useState(() => leerBorrador("nota", conversation.id));
  const [notePeople,setNotePeople] = useState<MentionPerson[]>([]);
  const noteBody = mentionBody(nota,notePeople);
  const [guardandoNota, setGuardandoNota] = useState(false);
  // Hay caja de texto libre (ventana normal, o la humana de Instagram/Messenger).
  const textoLibre = conversation.windowOpen || Boolean(conversation.humanWindow?.open);
  const selection = hasSelection(text, shop?.selection) ? shop?.selection : undefined;
  const foodPreset = conversation.composer.uazapi && textoLibre && !sending && !file && !grabando &&
    !replyTo && modo === "responder" ? foodButtonDraft(text, selection) : undefined;
  useImperativeHandle(shop?.insert, () => value => {
    if (!shop || !textoLibre) return "A janela para responder está fechada.";
    if (sending || grabando || file) return "Conclua o envio ou remova o anexo antes de inserir o link.";
    const next = mergeDraft(text, selection, value);
    if (draftTooLong(next, conversation.channel)) return "Encurte a resposta antes de incluir esses dados.";
    setModo("responder");
    setError(null);
    setText(next);
    shop.select(value);
    requestAnimationFrame(() => {
      const editor = taRef.current;
      editor?.focus();
      editor?.setSelectionRange(next.length, next.length);
      autogrow();
    });
    return null;
  });

  useEffect(() => {
    if (shop?.selection && !selection) shop.select();
  }, [shop, selection]);

  useEffect(() => {
    let cancelled = false;
    if (conversation.channel !== "whatsapp" || conversation.composer.uazapi || conversation.composer.wame) { setTemplates([]); return; }
    fetch("/api/templates")
      .then((r) => (r.ok ? r.json() : { templates: [] }))
      .then((d: { templates?: TemplateDto[] }) => {
        if (!cancelled)
          setTemplates((d.templates ?? []).filter((t) => t.status === "approved"));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [conversation.channel, conversation.composer.uazapi, conversation.composer.wame]);

  // 039: al elegir «Responder» se escribe ya, sin buscar el campo.
  useEffect(() => {
    if (replyTo) taRef.current?.focus();
  }, [replyTo]);

  // 074: la sugerencia se escribe en la caja de responder; no sale sola.
  useEffect(() => {
    if (!draft) return;
    setModo("responder");
    setText(previous=>draft.append && previous.trim() ? previous.trimEnd()+"\n"+draft.text : draft.text);
    setError(null);
    requestAnimationFrame(() => {
      const el = taRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
      autogrow();
    });
    // Solo cuando llega una sugerencia nueva (`nonce`), no en cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft?.nonce]);

  // 043 — Soltar un archivo fuera del chat abriría el archivo en la pestaña y
  // el CRM (con el borrador) se perdería. Mientras haya conversación abierta,
  // un archivo soltado en otro punto de la página no hace nada.
  useEffect(() => {
    const esArchivo = (e: globalThis.DragEvent) =>
      Array.from(e.dataTransfer?.types ?? []).includes("Files");
    const frenar = (e: globalThis.DragEvent) => {
      if (esArchivo(e)) e.preventDefault();
    };
    window.addEventListener("dragover", frenar);
    window.addEventListener("drop", frenar);
    return () => {
      window.removeEventListener("dragover", frenar);
      window.removeEventListener("drop", frenar);
    };
  }, []);

  // La URL del preview de imagen se libera al reemplazar/limpiar el archivo.
  useEffect(() => {
    return () => {
      if (filePreview) URL.revokeObjectURL(filePreview);
    };
  }, [filePreview]);

  // 051 — Cada cambio se guarda como borrador (vaciar la caja lo borra; enviar
  // la vacía). El adjunto no: 028 D5.
  useEffect(() => {
    guardarBorrador("responder", conversation.id, text);
  }, [text, conversation.id]);
  useEffect(() => {
    guardarBorrador("nota", conversation.id, nota);
  }, [nota, conversation.id]);
  // Un borrador largo vuelve con la caja a su altura.
  useEffect(() => {
    // Solo al montar: después lo hace onChange.
    autogrow();
  }, []);

  // 049 — La lista se pide una vez: el compositor se monta de nuevo con cada
  // conversación (028 D5).
  useEffect(() => {
    let vivo = true;
    fetch("/api/quick-replies")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { respuestas?: RespuestaRapida[]; puedeEditar?: boolean } | null) => {
        if (!vivo || !d) return;
        setRespuestas(d.respuestas ?? []);
        setPuedeEditarRespuestas(Boolean(d.puedeEditar));
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, []);

  useLayoutEffect(() => {
    const el = taRef.current;
    if (!el || emojiCaret.current === null) return;
    el.focus();
    el.setSelectionRange(emojiCaret.current, emojiCaret.current);
    emojiCaret.current = null;
    autogrow();
  }, [text]);

  function autogrow() {
    growEditor(taRef.current);
  }

  /** 049 — Relee el `/atajo` que hay antes del cursor (al teclear, hacer clic o moverse). */
  function releerToken() {
    const el = taRef.current;
    if (!el) return;
    const t = el.selectionStart === el.selectionEnd ? tokenRapido(el.value, el.selectionStart) : null;
    setToken((antes) => {
      if (t?.inicio !== antes?.inicio || t?.consulta !== antes?.consulta) setActiva(0);
      return t;
    });
    if (!t) setCerradoEn(null);
  }

  /** 049 — Cambia el `/atajo` por la respuesta (con `{nombre}` relleno); no envía. */
  function elegirRespuesta(r: RespuestaRapida) {
    const el = taRef.current;
    if (!el) return;
    const command = r === productCommand ? shop?.open : r === foodCommand ? shop?.openFood : undefined;
    if (command) {
      if (token) setText(aplicarRespuesta(text, token.inicio, el.selectionStart, "").texto);
      setToken(null);
      setCerradoEn(null);
      setAtalhosAbertos(false);
      command();
      return;
    }
    const insercao = rellenarVariables(r.texto, conversation.contact.name);
    if (token) {
      const next = aplicarRespuesta(text, token.inicio, el.selectionStart, insercao);
      emojiCaret.current = next.cursor;
      setText(next.texto);
    } else {
      insertEmoji(insercao);
    }
    setToken(null);
    setCerradoEn(null);
    setAtalhosAbertos(false);
  }

  /** 041 — El emoji entra en el cursor (o en lugar de la selección); no envía. */
  function insertEmoji(emoji: string) {
    const el = taRef.current;
    if (!el || sending) return;
    const next = insertAtSelection(text, el.selectionStart, el.selectionEnd, emoji);
    if (next.text === text) {
      // Reemplazar un emoji por el mismo no cambia el texto ni dispara el
      // efecto: el cursor se coloca aquí.
      el.focus();
      el.setSelectionRange(next.caret, next.caret);
      return;
    }
    emojiCaret.current = next.caret;
    setText(next.text);
  }

  function pickFile(f: File | null) {
    if (filePreview) URL.revokeObjectURL(filePreview);
    setFile(f);
    setFilePreview(f && f.type.startsWith("image/") ? URL.createObjectURL(f) : null);
    setError(null);
  }

  /**
   * 042 — Un archivo del portapapeles o soltado en el chat: se valida
   * aquí y queda como adjunto. Nunca envía.
   */
  function attachFile(files: File[], origen: "paste" | "drop") {
    if (sending || mediaSending.current) return;
    if (!conversation.composer.media) {
      setError(`O canal ${CHANNEL_LABEL[conversation.channel]} não aceita anexos.`);
      return;
    }
    if (!textoLibre) {
      setError("A janela de atendimento está fechada. Envie um modelo aprovado para retomar a conversa.");
      return;
    }
    if (modo === "nota") {
      setError("Selecione Responder para anexar um arquivo à conversa.");
      return;
    }
    const result = validarAdjunto(files, origen);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    pickFile(result.file);
    taRef.current?.focus();
  }

  function isFileDrag(e: DragEvent<HTMLDivElement>) {
    return Array.from(e.dataTransfer.types).includes("Files");
  }

  /** Con un diálogo modal abierto (reenviar imagen), soltar no adjunta atrás. */
  function modalAbierto(e: DragEvent<HTMLDivElement>) {
    return e.currentTarget.querySelector('[role="dialog"][aria-modal="true"]') !== null;
  }

  /**
   * 043 — La conversación entera (el hilo, que llega como `children`, y el
   * compositor) acepta imágenes y PDF. Solo reacciona a arrastres de
   * archivos: arrastrar texto o un enlace sigue como siempre.
   */
  const agendaAction = (renderTrigger?: (open: () => void) => ReactNode) => agenda && (
    <ChatAgenda key={`agenda-${conversation.id}`} group={conversation.group}
      noticeOrigin={conversation.archived ? undefined : "inbox"}
      whatsapp={conversation.channel === "whatsapp"} allowAudio={conversation.channel === "whatsapp" && conversation.composer.media}
      uazapi={conversation.composer.uazapi} target={{conversationId:conversation.id}}
      contactId={conversation.contact.id} name={conversation.contact.name} onSent={onSent}
      renderTrigger={renderTrigger} />
  );
  function withDropZone(content: ReactNode, conError = false) {
    const acceptsDrop = conversation.composer.media && textoLibre && !sending && modo !== "nota";
    return (
      <div
        role="region"
        aria-label="Conversa: anexar imagem ou PDF"
        // 061 — El hilo con su compositor es una tarjeta en escritorio. El
        // fondo (con sus dibujos) es de la tarjeta: hilo y compositor van
        // transparentes encima, así los dibujos no se cortan entre los dos.
        className={chatSurface}
        onDragEnter={(e) => {
          if (!isFileDrag(e)) return;
          e.preventDefault();
          dragDepth.current++;
          if (acceptsDrop && !modalAbierto(e)) setDragging(true);
        }}
        onDragOver={(e) => {
          if (!isFileDrag(e)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = acceptsDrop ? "copy" : "none";
        }}
        onDragLeave={(e) => {
          if (!isFileDrag(e)) return;
          dragDepth.current = Math.max(0, dragDepth.current - 1);
          if (dragDepth.current === 0) setDragging(false);
        }}
        onDrop={(e) => {
          if (!isFileDrag(e)) return;
          e.preventDefault();
          dragDepth.current = 0;
          setDragging(false);
          if (modalAbierto(e)) return;
          attachFile(Array.from(e.dataTransfer.files), "drop");
        }}
      >
        {children}
        {agenda && <ScheduledNotes query={new URLSearchParams({conversationId:conversation.id}).toString()}/>}
        {content}
        {conError && error && (
          <p role="alert" className="bg-background px-[18px] pb-3 text-xs text-destructive">
            {error}
          </p>
        )}
        {dragging && acceptsDrop && (
          <div
            role="status"
            className="pointer-events-none absolute inset-2 z-20 flex items-center justify-center rounded-xl border-2 border-dashed border-brand bg-brand-tint p-4"
          >
            <p className="rounded-md bg-background px-4 py-3 text-center text-sm font-semibold text-brand-ink shadow-sm">
              Solte uma imagem ou um PDF para anexar
            </p>
          </div>
        )}
      </div>
    );
  }

  async function apiSend(path: string, init: RequestInit): Promise<string | null> {
    try {
      const res = await fetch(path, init);
      if (res.ok) return null;
      // apiError responde `{ error: { code, message } }`.
      const data = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      return data?.error?.message ?? `Erro ${res.status}`;
    } catch {
      return "Não foi possível conectar ao servidor. Sua mensagem está aqui para você tentar novamente.";
    }
  }

  async function submit() {
    if (savingSignature) return;
    setError(null);
    const command = /^\/produto$/i.test(text.trim()) ? shop?.open : /^\/card[aá]pio$/i.test(text.trim()) ? shop?.openFood : undefined;
    if (command) {
      setText("");
      setToken(null);
      setAtalhosAbertos(false);
      command();
      return;
    }
    if (file && selection?.shareId) {
      setError("Envie o link e o anexo em mensagens separadas para registrar o produto.");
      return;
    }

    if (file) {
      // El adjunto sí espera: sube el archivo y no tiene sentido encolar otro
      // mientras tanto.
      if (mediaSending.current) return;
      mediaSending.current = true;
      dragDepth.current = 0;
      setDragging(false);
      setSending(true);
      const form = new FormData();
      form.set("file", file);
      const caption = text.trim();
      if (caption) form.set("caption", caption);
      if (replyTo) form.set("replyToMessageId", replyTo.id);
      const err = await apiSend(
        `/api/conversations/${conversation.id}/messages/media`,
        { method: "POST", body: form }
      );
      setSending(false);
      mediaSending.current = false;
      if (err) {
        setError(err);
        return;
      }
      pickFile(null);
      setText("");
      if (taRef.current) taRef.current.style.height = "auto";
      onReplyChange?.(null);
      onSent();
      return;
    }

    const value = text.trim();
    if (!value) return;
    const mentions = mentionedPeople.filter(person => groupMentionPayload(value, [person]).mentions);
    if (mentions.length > 20) { setError("Mencione até 20 participantes por mensagem."); return; }
    setMentionToken(null);
    setMentionedPeople([]);
    // Aquí NO se espera al servidor. Enviar tarda ~1.5 s (el viaje a Meta) y
    // durante ese rato el renglón siguiente se escribía encima del anterior y
    // salía todo como un solo mensaje. El campo se limpia ya; la burbuja
    // "enviando" del hilo es la que informa el estado real.
    setText("");
    if (taRef.current) taRef.current.style.height = "auto";
    const cita = replyTo;
    onReplyChange?.(null);
    const err = await onSend(value, cita, mentions.length ? mentions : undefined, selection?.shareId);
    if (err) {
      setError(err);
      if (selection) shop?.select(selection);
      // 039: la cita vuelve con el texto.
      if (cita) onReplyChange?.(cita);
      setMentionedPeople(current => [...new Map([...mentions, ...current].map(person => [person.id, person])).values()]);
      // Lo que no salió vuelve al campo. Si ya empezaste a escribir otra cosa
      // se antepone en vez de pisarte: nada se pierde en silencio.
      setText((actual) => (actual ? `${value}\n${actual}` : value));
      taRef.current?.focus();
      setTimeout(autogrow, 0);
    }
  }

  /** 044 — La nota grabada sale por el mismo envío de adjuntos, marcada como voz. */
  async function enviarNota(nota: NotaGrabada): Promise<string | null> {
    if (mediaSending.current) return "Um anexo já está sendo enviado.";
    mediaSending.current = true;
    setSending(true);
    setError(null);
    const form = new FormData();
    form.set("file", nota.archivo);
    form.set("voice", "1");
    if (replyTo) form.set("replyToMessageId", replyTo.id);
    const err = await apiSend(`/api/conversations/${conversation.id}/messages/media`, {
      method: "POST",
      body: form,
    });
    setSending(false);
    mediaSending.current = false;
    if (err) return err;
    setGrabando(false);
    onReplyChange?.(null);
    onSent();
    return null;
  }

  // 022 — TikTok no tiene plantillas ni otra forma de reabrir: con la ventana
  // cerrada no hay nada que ofrecer, solo decir qué pasa y qué lo arregla.
  // 050 — Las pestañas van arriba en TODAS las ramas: anotar no depende de
  // la ventana de Meta, y con la ventana cerrada es cuando más se necesita.
  function mudarModo(valor: "responder" | "nota") {
    setModo(valor);
    setError(null);
    setAtalhosAbertos(false);
  }

  const pestanas = onNota ? (
    <div
      ref={tabsRef}
      role="tablist"
      aria-label="Tipo de mensagem"
      className={cn("mb-2 flex gap-2 border-b", modo === "nota" ? "border-warning-soft" : "border-border")}
      onKeyDown={(event) => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const next = event.key === "Home" ? "responder" : event.key === "End" ? "nota"
          : modo === "nota" ? "responder" : "nota";
        mudarModo(next);
        tabsRef.current?.querySelector<HTMLButtonElement>(`[data-tab="${next}"]`)?.focus();
      }}
    >
      {([
        ["responder", "Responder"],
        ["nota", "Nota interna"],
      ] as const).map(([valor, etiqueta]) => (
        <button
          key={valor}
          type="button"
          role="tab"
          data-tab={valor}
          id={composerId + "-" + valor}
          aria-controls={composerId + "-painel"}
          aria-selected={modo === valor}
          tabIndex={modo === valor ? 0 : -1}
          onClick={() => mudarModo(valor)}
          className={cn(
            "border-b-2 px-1.5 py-2 text-[13px] font-semibold transition-colors",
            modo === valor
              ? valor === "nota"
                ? "border-warning-text text-warning-text"
                : "border-brand text-brand-text"
              : "border-transparent text-text-3 hover:text-foreground"
          )}
        >
          {valor === "responder" && <MessageSquare aria-hidden="true" className="mr-1 inline size-3.5 align-[-2px]" />}
          {valor === "nota" && <Lock aria-hidden="true" className="mr-1 inline size-3 align-[-1px]" />}
          {etiqueta}
        </button>
      ))}
    </div>
  ) : null;

  const painel = onNota ? {
    role: "tabpanel",
    id: composerId + "-painel",
    "aria-labelledby": composerId + "-" + modo,
  } : {};

  async function guardarNota() {
    if (!onNota || !nota.trim() || noteBody.length > NOTA_MAX || guardandoNota) return;
    setGuardandoNota(true);
    setError(null);
    const err = await onNota(noteBody,notePeople.map(person=>person.id));
    setGuardandoNota(false);
    if (err) setError(err);
    else {setNota("");setNotePeople([]);if (notaRef.current) notaRef.current.style.height = "";}
  }

  if (onNota && modo === "nota") {
    return withDropZone(
      <div data-modo="nota" className={cn(editorFrame,"bg-warning-tint border-warning-soft focus-within:border-warning-text")}>
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          {pestanas}
          <p className="mb-2 text-xs font-medium text-warning-text">Visível somente para a equipe</p>
        </div>
        <div {...painel}>
        <div className="relative space-y-2">
          <textarea
            ref={notaRef}
            value={nota}
            maxLength={NOTA_MAX}
            rows={2}
            placeholder="Escreva uma nota interna…"
            aria-label="Nota interna"
            onChange={(e) => {setNota(e.target.value);growEditor(e.currentTarget);}}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void guardarNota();
              } else if (e.key === "Escape") {
                mudarModo("responder");
                requestAnimationFrame(() => tabsRef.current?.querySelector<HTMLButtonElement>('[data-tab="responder"]')?.focus());
              }
            }}
            className={editorInput}
          />
          <div className={editorFooter}>
            <div className="min-w-0 max-w-full">
              <MentionPicker kind="conversation" record={conversation.id} text={nota} onText={setNota}
                people={notePeople} onPeople={setNotePeople} disabled={guardandoNota} />
            </div>
            <button type="button" onClick={() => void guardarNota()}
              disabled={guardandoNota || !nota.trim() || noteBody.length>NOTA_MAX} className={cn(editorAction,"bg-[#905400] text-white hover:bg-[#774600]")}>
              <Lock size={16} aria-hidden />
              {guardandoNota ? "Salvando…" : "Salvar nota"}
            </button>
          </div>
        </div>
        {noteBody.length>NOTA_MAX && <p className="text-xs text-destructive">Reduza a nota para incluir as menções.</p>}
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        </div>
      </div>
    );
  }

  if (!conversation.windowOpen && (conversation.composer.wame || conversation.channel === "telegram")) {
    return withDropZone(
      <div className="px-[18px] py-3.5">
        {pestanas}
        <div {...painel}>
          <p className="rounded-md border border-warning-soft bg-warning-tint p-3 text-sm text-warning-text">
            Aguarde uma nova mensagem do cliente para responder pelo {CHANNEL_LABEL[conversation.channel]} via WAME.
          </p>
        </div>
      </div>,
      true,
    );
  }

  if (!conversation.windowOpen && conversation.channel === "tiktok") {
    return withDropZone(
      <div className="px-[18px] py-3.5">
        {pestanas}
        <div {...painel}>
        {agendaAction()}
        <div className="flex items-start gap-2 rounded-md border border-warning-soft bg-warning-tint p-3 text-sm text-warning-text">
          <Clock3 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.7} />
          <div>
            <p className="font-medium">A janela de 48 horas do TikTok está fechada.</p>
            <p className="opacity-80">
              O TikTok permite responder por até 48 horas após a última mensagem do cliente. Para continuar, aguarde uma nova mensagem dele.
            </p>
          </div>
        </div>
        </div>
      </div>,
      true
    );
  }

  // 024 — Instagram y Messenger no tienen plantillas. Pasadas 24 horas una
  // persona todavía puede contestar (hasta 7 días, sigue abajo con su aviso);
  // pasado ese plazo no hay nada que ofrecer salvo esperar al cliente.
  const human = conversation.humanWindow;
  const canal = CHANNEL_LABEL[conversation.channel];
  if (!conversation.windowOpen && human && !human.open) {
    return withDropZone(
      <div className="px-[18px] py-3.5">
        {pestanas}
        <div {...painel}>
        {agendaAction()}
        <div
          data-window="closed"
          className="flex items-start gap-2 rounded-md border border-warning-soft bg-warning-tint p-3 text-sm text-warning-text"
        >
          <Clock3 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.7} />
          <div>
            <p className="font-medium">A janela de atendimento de {canal} está fechada.</p>
            <p className="opacity-80">
              {canal} permite responder por até sete dias após a última mensagem. Aguarde outra mensagem do cliente para retomar a conversa.
            </p>
          </div>
        </div>
        </div>
      </div>,
      true
    );
  }

  if (!conversation.windowOpen && !human) {
    return withDropZone(
      <div className="px-[18px] py-3.5">
        {pestanas}
        <div {...painel}>
        {agendaAction()}
        <div className="mb-3 flex items-start gap-2 rounded-md border border-warning-soft bg-warning-tint p-3 text-sm text-warning-text">
          <Clock3 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.7} />
          <div>
            <p className="font-medium">A janela de 24 horas está fechada.</p>
            <p className="opacity-80">
              O WhatsApp permite mensagens de texto livre por 24 horas após a última mensagem do cliente. Para retomar a conversa, envie um modelo aprovado.
            </p>
          </div>
        </div>
        <TemplateSender conversationId={conversation.id} onSent={onSent} />
        </div>
      </div>,
      true
    );
  }

  // 049 — El menú de respuestas rápidas, si hay una `/` escribiéndose.
  const menuRapido = (respuestas !== null || Boolean(shop)) && (atalhosAbertos || (token !== null && cerradoEn !== token.inicio));
  const renderActions = (schedule?: () => void) => (
    <ComposerActions key={conversation.id} disabled={sending}
      attach={conversation.composer.media ? () => fileRef.current?.click() : undefined}
      product={file ? undefined : shop?.open}
      food={file ? undefined : shop?.openFood}
      orders={file ? undefined : commercialActions?.orders}
      billing={conversation.channel === "whatsapp" ? commercialActions?.billing : undefined}
      proposal={commercialActions?.proposal}
      schedule={schedule}
      onOpen={() => {
        setMentionToken(null);
        setAtalhosAbertos(false);
        if (token) setCerradoEn(token.inicio);
      }} />
  );
  const opcionesRapidas = menuRapido ? filtrarRespuestas(respuestas ?? [], token?.consulta ?? "").slice(0, 50) : [];
  if (menuRapido && shop) {
    for (const command of [shop.open && productCommand, shop.openFood && foodCommand]) {
      if (!command?.atajo.startsWith(token?.consulta.toLowerCase() ?? "")) continue;
      if (token?.consulta) opcionesRapidas.unshift(command);
      else opcionesRapidas.push(command);
    }
  }

  const canSubmit = file !== null || text.trim().length > 0;
  // 044 — Con la caja vacía el botón graba, como en WhatsApp.
  const puedeGrabar = conversation.composer.media && !file && !text.trim();

  const soloPersona = !conversation.windowOpen && Boolean(human?.open);
  const showWindow = !conversation.composer.uazapi && conversation.channel !== "telegram";

  return withDropZone(
    <div className={cn(editorFrame, "border-border bg-card focus-within:border-brand/50")}>
      <div className={actions.tabline}>
        {pestanas}
          {copilotEnabled && !conversation.archived && (
            <ConversationCopilot key={conversation.id + ":" + (dealContext?.id ?? "")} dealContext={dealContext} conversationId={conversation.id} whatsapp={conversation.channel === "whatsapp"}
              disabled={sending || Boolean(file) || Boolean(replyTo)}
              hasDraft={Boolean(text.trim())}
              onApply={suggestion => {
                setText(previous => previous.trim() ? previous.trimEnd() + "\n\n" + suggestion : suggestion);
                requestAnimationFrame(() => {
                  taRef.current?.focus();
                  autogrow();
                });
              }} />
          )}
      </div>
      <div {...painel}>
      {selection && shop && <ShopDraftPreview draft={selection} remove={() => {
        setText(removeSelection(text, selection));
        shop.select();
        taRef.current?.focus();
        requestAnimationFrame(autogrow);
      }}/>}
      {foodPreset && shop && <UazapiInteractive key={selection?.url}
        conversationId={conversation.id} preset={foodPreset}
        onSent={() => { setText(""); shop.select(); onSent(); }}/>}
      {soloPersona && (
        <div
          data-window="human"
          className="mb-2.5 flex items-start gap-2 rounded-md border border-info-soft bg-info-tint p-2.5 text-xs text-info-text"
        >
          <Clock3 className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.7} />
          <p>
            <span className="font-semibold">Somente uma pessoa pode responder.</span>{" "}
            Já se passaram mais de 24 horas desde a última mensagem do cliente: {canal}{" "}
            permite que sua equipe responda por até sete dias. O agente está fora da janela de atendimento automático.
          </p>
        </div>
      )}
      {templates.length > 0 && !file && (
        <div className="mb-2.5 flex flex-wrap gap-1.5">
          {templates.slice(0, 4).map((t) => (
            <button
              key={t.id}
              className="rounded-full border border-border-strong bg-background px-3 py-1 text-xs font-semibold text-text-2 transition-colors hover:border-brand hover:bg-brand-tint hover:text-brand-text"
              onClick={() => {
                const firstName = conversation.contact.name.split(" ")[0] ?? "";
                setText(t.body.replace(/\{\{\s*1\s*\}\}/g, firstName));
                taRef.current?.focus();
                setTimeout(autogrow, 0);
              }}
              title={t.body}
            >
              {t.name.replace(/_/g, " ")}
            </button>
          ))}
        </div>
      )}

      {replyTo && (
        <div
          data-replying-to={replyTo.id}
          className="mb-2.5 flex items-center gap-2 rounded-md border bg-subtle p-2"
        >
          <QuoteBlock
            cita={citaDe(replyTo)}
            contactName={conversation.contact.name}
            className="flex-1"
          />
          <button
            onClick={() => onReplyChange?.(null)}
            aria-label="Cancelar resposta"
            title="Cancelar resposta"
            className="shrink-0 rounded p-1 text-text-3 hover:bg-secondary hover:text-foreground"
          >
            <X className="h-4 w-4" strokeWidth={1.7} />
          </button>
        </div>
      )}

      {file && (
        <div className="mb-2.5 flex items-center gap-2.5 rounded-md border bg-subtle p-2.5">
          {filePreview ? (
            <ImagePreview
              allowTab={/^image\/(png|jpeg|gif|webp|avif)$/i.test(file.type)}
              src={filePreview}
              alt={file.name}
              className="h-14 w-14 rounded object-cover"
            />
          ) : (
            <FileText className="h-8 w-8 shrink-0 text-brand" strokeWidth={1.5} />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{file.name}</p>
            <p className="text-xs text-text-3">
              {formatBytes(file.size)} · o texto abaixo será a legenda do anexo
            </p>
          </div>
          <button
            onClick={() => pickFile(null)}
            disabled={sending}
            aria-label="Remover anexo"
            className="rounded p-1 text-text-3 hover:bg-secondary hover:text-foreground"
          >
            <X className="h-4 w-4" strokeWidth={1.7} />
          </button>
        </div>
      )}

      {grabando ? (
        <VoiceRecorder
          onSend={enviarNota}
          onCancel={() => setGrabando(false)}
          onError={(msg) => {
            setGrabando(false);
            setError(msg);
          }}
        />
      ) : (
      <div className="relative space-y-2">
        <input
          ref={fileRef}
          type="file"
          className="hidden"
          disabled={sending}
          onChange={(e) => {
            if (!sending) pickFile(e.target.files?.[0] ?? null);
            // Elegir el mismo archivo otra vez también avisa.
            e.target.value = "";
          }}
        />
        {mentionMenu && <div id={mentionListId} role="listbox" aria-label="Participantes do grupo"
          className="max-h-48 overflow-auto rounded-xl border bg-card p-1.5 shadow-sm">
          {mentionOptions.map((person, index) => <button type="button" role="option" aria-selected={index === activeMention}
            id={mentionListId + "-" + index} key={person.id}
            className={cn("flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-sm hover:bg-secondary",
              index === activeMention && "bg-secondary")}
            onMouseDown={event => event.preventDefault()} onClick={() => chooseMention(person)}>
            <span className="min-w-0 break-words font-medium">{person.name ?? "Participante"}</span>
            <span className="shrink-0 text-xs text-muted-foreground">Final {mentionNumber(person.id).slice(-6)}</span>
          </button>)}
          {!mentionOptions.length && <div className="flex flex-wrap items-center justify-between gap-1 px-2 py-1.5">
            <p role="status" className="text-sm text-muted-foreground">{groupDirectory?.available === false
              ? "Lista de participantes indisponível." : groupDirectory?.people ? "Nenhum participante encontrado." : "Carregando participantes…"}</p>
            {groupDirectory?.available === false && <Button size="sm" variant="ghost" type="button"
              onMouseDown={event => event.preventDefault()} onClick={groupDirectory.refresh}>Tentar novamente</Button>}
          </div>}
        </div>}
        {menuRapido && !mentionMenu && (
          <QuickReplyMenu
            opciones={opcionesRapidas}
            activa={activa}
            vacio={!shop && (respuestas ?? []).length === 0}
            puedeEditar={puedeEditarRespuestas}
            onElegir={elegirRespuesta}
            onActiva={setActiva}
          />
        )}
        {conversation.channel === "whatsapp" && formattingOpen && (
          <div className="mb-1 border-b border-border pb-1">
            <WhatsAppFormatToolbar id={formattingId} editor={taRef} disabled={sending} maxCharacters={file ? undefined : 4096} onChange={value => {
              setText(value);
              requestAnimationFrame(autogrow);
            }} />
          </div>
        )}
        <textarea
          ref={taRef}
          placeholder={file ? "Legenda do anexo (opcional)…" : groupDirectory ? "Escreva uma resposta ou digite @ para mencionar…" : "Escreva uma resposta…"}
          aria-label="Mensagem"
          aria-autocomplete={groupDirectory && !file ? "list" : undefined}
          aria-controls={mentionMenu ? mentionListId : undefined}
          aria-activedescendant={mentionMenu && mentionOptions[activeMention] ? mentionListId + "-" + activeMention : undefined}
          value={text}
          rows={2}
          onPaste={(e) => {
            const images = Array.from(e.clipboardData.items).filter(
              (item) => item.kind === "file" && item.type.startsWith("image/")
            );
            if (images.length === 0) return; // texto: el pegado de siempre
            e.preventDefault();
            const files = images.map((item) => item.getAsFile());
            if (files.some((f) => !f)) {
              setError("Não foi possível ler a imagem da área de transferência. Copie-a novamente.");
              return;
            }
            attachFile(files as File[], "paste");
          }}
          onChange={(e) => {
            setText(e.target.value);
            autogrow();
            releerToken();
            checkMention(e.currentTarget);
          }}
          onSelect={event => { releerToken(); checkMention(event.currentTarget); }}
          onBlur={() => {
            setMentionToken(null);
            setToken(null);
            setAtalhosAbertos(false);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (mentionMenu) {
              if (e.key === "Escape") {
                e.preventDefault();
                setMentionToken(null);
                return;
              }
              if (mentionOptions.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
                e.preventDefault();
                setActiveMention(index => (index + (e.key === "ArrowDown" ? 1 : mentionOptions.length - 1)) % mentionOptions.length);
                return;
              }
              if (mentionOptions[activeMention] && ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab")) {
                e.preventDefault();
                chooseMention(mentionOptions[activeMention]);
                return;
              }
            }
            // 049 — Con el menú abierto, el teclado es suyo.
            if (menuRapido) {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const n = opcionesRapidas.length;
                if (n) setActiva((i) => (i + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
                return;
              }
              if ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab") {
                e.preventDefault();
                const elegida = opcionesRapidas[activa];
                if (elegida) elegirRespuesta(elegida);
                else {
                  setAtalhosAbertos(false);
                  if (token) setCerradoEn(token.inicio);
                }
                return;
              }
              if (e.key === "Escape") {
                e.preventDefault();
                setAtalhosAbertos(false);
                if (token) setCerradoEn(token.inicio);
                return;
              }
            }
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void submit();
            } else if (e.key === "Escape" && replyTo) {
              onReplyChange?.(null);
            }
          }}
          className={editorInput}
        />
        <div className={cn(editorFooter, actions.footer)}>
        <div role="group" aria-label="Ferramentas da resposta" className="crm-reply-tools flex min-w-0 flex-nowrap items-center gap-0 sm:gap-1">
          {agenda ? agendaAction(renderActions) : renderActions()}
          {groupDirectory && !file && <button type="button" className={chatTool} title="Mencionar participante" aria-label="Mencionar participante"
            onClick={() => {
              const editor = taRef.current;
              if (!editor) return;
              const start = editor.selectionStart;
              const inserted = start && !/\s/u.test(text.charAt(start - 1)) ? " @" : "@";
              const value = text.slice(0, start) + inserted + text.slice(editor.selectionEnd);
              setText(value);
              setMentionToken(groupMentionToken(value, start + inserted.length));
              setActiveMention(0);
              requestAnimationFrame(() => { editor.focus(); editor.setSelectionRange(start + inserted.length, start + inserted.length); });
            }}><AtSign size={17} aria-hidden /></button>}
          {conversation.channel==="whatsapp"&&conversation.composer.media&&modo==="responder"&&!file&&text.trim()&&!sending&&<ManualVoice key={conversation.id+text} id={conversation.id} text={text.trim()} className={chatTool} onSend={async archivo=>{const err=await enviarNota({archivo,segundos:0});if(!err&&!/(https?:|www\.|R\$|\d+[.,]\d{2}|código|pix)/i.test(text))setText("");if(err)setError(err);return err}}/>}
          <EmojiPicker
            triggerClassName={chatTool}
            disabled={sending}
            onSelect={insertEmoji}
            onOpen={() => setAtalhosAbertos(false)}
          />
          {conversation.channel === "whatsapp" && (
            <button
              type="button"
              className={cn(chatTool, formattingOpen && "bg-brand-tint text-brand-ink")}
              aria-label="Formatar mensagem"
              aria-expanded={formattingOpen}
              aria-controls={formattingOpen ? formattingId : undefined}
              title="Formatar mensagem"
              disabled={sending}
              onClick={() => setFormattingOpen(open => !open)}
            >
              <Type aria-hidden="true" size={17} />
            </button>
          )}
          {canSign && <ReplySignature id={conversation.id} disabled={savingSignature || sending} onSaving={setSavingSignature}/>}
          {respuestas !== null && (
            <button
              type="button"
              title="Respostas rápidas"
              aria-label="Respostas rápidas"
              aria-expanded={menuRapido}
              disabled={sending}
              className={cn(chatTool, menuRapido && "bg-brand-tint text-brand-ink")}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                setActiva(0);
                if (menuRapido && token) setCerradoEn(token.inicio);
                setAtalhosAbertos(!menuRapido);
                taRef.current?.focus();
              }}
            >
              <Bookmark aria-hidden="true" size={17} strokeWidth={1.7} />
            </button>
          )}
          {conversation.composer.uazapi && <span aria-hidden className="mx-1 hidden h-4 w-px bg-border sm:block" />}
          {conversation.composer.uazapi && (
            <UazapiInteractive
              key={`interactive-${conversation.id}`}
              conversationId={conversation.id}
              onSent={onSent}
            />
          )}
        </div>
        {puedeGrabar && (
          <button
            onClick={() => {
              setError(null);
              setGrabando(true);
            }}
            disabled={sending}
            aria-label="Gravar mensagem de voz"
            title="Gravar mensagem de voz"
            className={cn(actions.primary, actions.mic)}
          >
            <Mic size={17} strokeWidth={1.85} aria-hidden />
          </button>
        )}
          <button
            onClick={() => void submit()}
            disabled={sending || savingSignature || !canSubmit}
            aria-label="Enviar"
            title="Enviar"
            className={cn(actions.primary, actions.send)}
          >
            <span className="sr-only">{sending ? "Enviando…" : "Enviar"}</span>
            <SendHorizontal size={17} strokeWidth={1.85} aria-hidden />
          </button>
        </div>
      </div>
      )}
      {(error || showWindow) && (
        <div className="mt-1.5 flex items-center justify-between">
          {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
          {showWindow && (
            <p className="ml-auto font-mono text-[10.5px] tracking-[0.04em] text-text-3">
              {soloPersona
                ? `Atendimento humano · restam ${formatRemainingLong(human!.remainingMs)}`
                : `Janela aberta · restam ${formatRemaining(conversation.windowRemainingMs)}`}
            </p>
          )}
        </div>
      )}
      </div>
    </div>
  );
}
