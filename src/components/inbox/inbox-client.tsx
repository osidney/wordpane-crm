"use client";
import {changedId,inboxRefresh,mergeRows,mergeCare} from "@/lib/inbox-refresh";
import { threadSnapshot } from "@/lib/inbox-reading";
import { InboxPhotos } from "./customer-avatar";
import {CareContext,CareDetails} from "./care";
import {emptyCare,type CareDirectory} from "@/lib/inbox-care";

import { ArchiveAction } from "./archive-action";
import { ConversationSoundButton } from "./conversation-sound-button";
import { ThreadSearch } from "./thread-search";
import { chatHeader } from "./chat-layout";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useInboxView, useInboxViewport, panelMedia, phoneMedia } from "./inbox-view";
import { NewConversation, type OutboundNumber } from "./new-conversation";
import view from "./inbox-layout.module.css";
import { Button } from "@/components/ui/button";
import { ChevronLeft, Maximize2, Minimize2, MessageSquareText, PanelRightOpen, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { ConversationContactIdentity } from "./conversation-contact-identity";
import type { NotaDto } from "@/lib/notas";
import type { EventoHiloDto } from "@/lib/eventos-hilo";
import type {
  ConversationDto,
  MessageDto,
  QuotedMessageDto,
} from "@/lib/types";
import type { Channel } from "@/lib/channels";
import { canalReacciona, MOTIVO_VENTANA_CERRADA, type ReaccionDto } from "@/lib/reacciones";
import { useEvents } from "@/components/use-events";

import type { TeamDirectory } from "@/lib/work-queue";
import { ConversationAccess } from "@/components/team/conversation-access";
import { Assignment } from "@/components/team/assignment";
import {brandForAccount} from "@/components/channel-badge";
import {isEmailPlatform} from "@/lib/zernio-inbox";
import {PortalThread} from "./portal-thread";
import {usePortalFeed} from "./portal-feed";
import {portalItem} from "@/lib/portal-inbox";
import {SocialThread,useSocialInbox} from "./social-thread";
import { Thread } from "./zernio-inbox";
import { useEmailInbox } from "./use-email-inbox";
import type { InboxAccount, InboxEmail } from "@/lib/zernio-inbox";
import { ConversationList } from "./conversation-list";
import { TeamLink } from "./team-link";
import { SupportLink } from "./support-link";
import { useFijar } from "./use-fijar";
import { PinHeaderButton } from "./pin-toggle";
import { MessageThread } from "./message-thread";
import type { GroupMention } from "@/lib/whatsapp-group-mentions";
import { useGroupParticipants } from "./group-mentions";
import { GroupDetails } from "./group-details";
import { Composer } from "./composer";
import { useProposalsEnabled } from "@/components/proposals/module-context";
import { useConversationShop } from "./conversation-shop";
import {
  EVENTO_ABRIR_CONVERSACION,
  setConversacionAbierta,
} from "@/components/avisos-de-mensajes";
import { citaDe, PEDIR_EN_TEXTO } from "./helpers";
import { marcarBandejaMontada, publicarLista } from "@/lib/lista-compartida";
import { ContactPanel } from "./contact-panel";

/**
 * Texto que ya salió del compositor pero cuyo POST todavía viaja. Existe solo
 * en el cliente: se pinta como burbuja "enviando" para que escribir el
 * siguiente renglón no espere a Meta (~1,5 s de ida y vuelta).
 */
type PendingOut = {
  id: string;
  conversationId: string;
  text: string;
  /** 039: la cita viaja también en la burbuja provisional. */
  replyTo: QuotedMessageDto | null;
  createdAt: string;
};

export function InboxClient({
  channels,
  showCommunity=false, canDelete = false,
  canManageAccess = false,
  customerPortal = false,
  feedback = false,
  legal = false,
  shopOrders = false,
  food = false,
  foodHistory = false,
  foodWrite = false,
  canBill = false,
  canViewProposals = false,
  canSendBill = false,
  canSendProposal = false,
  wordpaneTickets = false,
  showBusinessRecords = false,
  team, emailAccounts, agenda = false, showMeeting = false, canOperateInbox = false, instagramComments = false,
}: {
  team: TeamDirectory;
  channels: readonly Channel[];
  emailAccounts: InboxAccount[]; agenda?: boolean;
  showMeeting?: boolean;
  /** 026 — Eliminar es irreversible: solo quien administra ve la opción. */
  showCommunity?:boolean; canDelete?: boolean;
  canManageAccess?: boolean;
  canOperateInbox?: boolean;
  instagramComments?: boolean;
  customerPortal?: boolean;
  feedback?: boolean;
  legal?: boolean;
  shopOrders?: boolean;
  food?: boolean;
  foodHistory?: boolean;
  foodWrite?: boolean;
  canBill?: boolean;
  canViewProposals?: boolean;
  canSendBill?: boolean;
  canSendProposal?: boolean;
  wordpaneTickets?: boolean;
  showBusinessRecords?: boolean;
}) {
  const mail = useEmailInbox(emailAccounts);
  const social=useSocialInbox(showCommunity);
  const [email,setEmail] = useState<InboxEmail | null>(null);
  const [info,setCare]=useState(emptyCare);
  const members=useMemo(()=>Object.fromEntries(team.members.map(m=>[m.id,m])),[team]);
  const [conversations, setConversations] = useState<ConversationDto[] | null>(
    null
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [findIn, setFindIn] = useState<string | null>(null);
  const searchButton = useRef<HTMLButtonElement>(null);
  const [messages, setMessages] = useState<MessageDto[]>([]);
  // 050 — Las notas internas de la conversación abierta.
  const [notas, setNotas] = useState<NotaDto[]>([]);
  // 054 — Cambios de etapa y traspaso, para pintarlos en el hilo.
  const [eventos, setEventos] = useState<EventoHiloDto[]>([]);
  const [pending, setPending] = useState<PendingOut[]>([]);
  // 039: el mensaje al que se está respondiendo citando.
  const [replyTo, setReplyTo] = useState<MessageDto | null>(null);
  // 074: texto sugerido para la caja (pedir en texto un mensaje no soportado).
  const [dealContext,setDealContext] = useState<{conversation:string;id:string;title:string}|null>(null);
  const [draft, setDraft] = useState<{
    conversationId: string;
    text: string;
    nonce: number;
    append?:boolean;
    recovery?:string;
  } | null>(null);
  const selected = conversations?.find((c) => c.id === selectedId) ?? null;
  const activeKey = email?.key ?? selected?.id ?? null;
  const {compact, toggleList, focus, toggleFocus, drawer: drawerOpen, panelOpen, togglePanel, shopWide} =
    useInboxView(activeKey);
  const [detailRev, setDetailRev] = useState(0);
  const searchParams = useSearchParams();
  const conversationParam = searchParams.get("conversation");
  const foodEnabled = food && !selected?.archived;
  const canReply = canOperateInbox && !selected?.archived;
  const proposals = useProposalsEnabled() && canViewProposals;
  const [commercialRequest, setCommercialRequest] = useState<{
    id: string; action: "billing" | "proposal"; nonce: number;
  }>();
  const shop = useConversationShop((shopOrders || foodEnabled) && !selected?.group && !email ? selected : null, canReply, shopWide,
    () => setDetailRev(value => value + 1),
    shopOrders && (!conversationParam || conversationParam === selected?.id) ? searchParams.get("loja") : null,
    { shopOrders, food: foodEnabled, foodHistory, foodWrite });
  useEffect(() => {
    if (!panelOpen || shop.open || commercialRequest?.id !== activeKey) setCommercialRequest(undefined);
  }, [activeKey, panelOpen, shop.open, commercialRequest?.id]);
  function openCommercial(action: "billing" | "proposal") {
    if (!selected || !canReply || selected.group) return;
    shop.close();
    togglePanel(true);
    setCommercialRequest({ id: selected.id, action, nonce: Date.now() });
  }
  const setSentShopShare = shop.setSent;
  const drawer = shop.open ? shop.drawer : Boolean(selected && drawerOpen);
  const [connected,setConnected] = useState<{instagramDirectory?:boolean;channels:Channel[];mailboxes:string[];numbers?:OutboundNumber[]}>();
  const panelRef = useRef<HTMLElement>(null);
  const showDetails = useRef<HTMLButtonElement>(null);
  const wasDrawer = useRef(false);
  useEffect(() => {
    const panel = panelRef.current;
    if (drawer) {
      panel?.focus({preventScroll:true});
    } else if (wasDrawer.current &&
        (document.activeElement === document.body || panel?.contains(document.activeElement))) {
      // O botão só volta a existir na renderização em que o painel fecha.
      showDetails.current?.focus({preventScroll:true});
    }
    wasDrawer.current = drawer;
  },[drawer]);
  const [noteRequest, setNoteRequest] = useState<{ conversationId: string } | null>(null);
  // Se incrementa con cada evento SSE que puede cambiar la etapa/lead o el
  // estado del agente: el panel de detalles lo observa y refetch en vivo.
  const [registrationRev, setRegistrationRev] = useState(0);

  const selectedIdRef = useRef<string | null>(null);
  selectedIdRef.current = selectedId;
  // 045 — El aviso sonoro no suena por la conversación que ya estás mirando.
  useEffect(() => {
    setConversacionAbierta(selectedId);
    return () => setConversacionAbierta(null);
  }, [selectedId]);

  const tmpSeq = useRef(0);
  // Los envíos salen en fila: el compositor ya no espera, pero WhatsApp debe
  // recibir "hola" antes que el renglón siguiente. Sin esta cadena, dos POST
  // simultáneos pueden llegar a Meta en desorden.
  const sendQueue = useRef<Promise<unknown>>(Promise.resolve());

  const listReady=useRef(false);
  const refetchConversations=useMemo(()=>inboxRefresh(async requested=>{
    const ids=listReady.current ? requested : undefined;
    const query="/api/conversations?include=adiadas&care=1"+(ids?"&ids="+ids.join(","):"");
    const res=await fetch(query,{signal:AbortSignal.timeout(20000)}).catch(()=>null);
    if(!res?.ok){listReady.current=false;return;}
    const data=await res.json() as {conversations:ConversationDto[];care?:CareDirectory};
    setCare(prev=>ids ? mergeCare(prev,ids,data.care??emptyCare) : data.care??emptyCare);
    setConversations(prev=>ids && prev ? mergeRows(prev,ids,data.conversations) : data.conversations);
    listReady.current=true;
  }),[]);
  useEffect(()=>{
    if(conversations) publicarLista(conversations.filter(c=>!c.postponedUntil));
  },[conversations]);
  // 070 — Chats fijados (de cada usuario).
  const fijar = useFijar(conversations, setConversations, refetchConversations);

  // 064 — Los eventos en vivo recargan la lista juntos: una ráfaga de
  // mensajes es una petición, no una por evento, y nunca dos a la vez.
  const refetchJunta = refetchConversations;
  useEffect(() => {
    const update = () => {
      if (document.visibilityState === "visible") void refetchJunta();
    };
    const timer = setInterval(update, 60000);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [refetchJunta]);
  useEffect(() => marcarBandejaMontada(), []);

  // Capturar a contagem antes do PATCH: a lista volta do servidor com zero.
  const rowsRef = useRef(conversations);
  rowsRef.current = conversations;
  const openingUnread = useRef<number | null>(null);
  const [firstUnread, setFirstUnread] = useState<string | null>();
  const messageRequest = useRef(0);
  const arriving = useRef<Map<string, MessageDto> | null>(null);
  const refetchMessages = useCallback(async (conversationId: string) => {
    if (selectedIdRef.current !== conversationId) return;
    const request = ++messageRequest.current;
    const arrivals = arriving.current ??= new Map<string, MessageDto>();
    const res = await fetch(
      `/api/conversations/${conversationId}/messages`
    ).catch(() => null);
    const data = res?.ok ? await res.json().catch(() => null) as { messages: MessageDto[] } | null : null;
    // A combinação de id e sequência também protege a troca A → B → A.
    if (selectedIdRef.current !== conversationId || request !== messageRequest.current) return;
    arriving.current = null;
    if (!data) return;
    const snapshot = threadSnapshot(data.messages, arrivals, openingUnread.current ?? 0);
    if (openingUnread.current !== null) {
      setFirstUnread(snapshot.firstUnread);
      openingUnread.current = null;
    }
    setMessages(snapshot.messages);
  }, []);

  const markRead = useCallback((id: string) => {
    void fetch(`/api/conversations/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ markRead: true }),
    }).catch(() => null);
  }, []);
  const visibleId = selected?.id;
  useEffect(() => {
    // Uma conversa abandonada ou com falha de carregamento continua pendente.
    if (visibleId && firstUnread !== undefined && selectedIdRef.current === visibleId) markRead(visibleId);
  }, [visibleId, firstUnread, markRead]);

  const refetchNotas = useCallback(async (conversationId: string) => {
    const res = await fetch(`/api/conversations/${conversationId}/notes`).catch(() => null);
    if (!res?.ok) return;
    const data = (await res.json()) as { notas: NotaDto[] };
    if (selectedIdRef.current === conversationId) setNotas(data.notas);
  }, []);

  const refetchEventos = useCallback(async (conversationId: string) => {
    const res = await fetch(`/api/conversations/${conversationId}/eventos`).catch(() => null);
    if (!res?.ok) return;
    const data = (await res.json()) as { eventos: EventoHiloDto[] };
    if (selectedIdRef.current === conversationId) setEventos(data.eventos);
  }, []);

  useEffect(() => {
    void refetchConversations();
  }, [refetchConversations]);

  const select = useCallback(
    (id: string) => {
      setEmail(null);
      if (selectedIdRef.current === id) {
        void refetchMessages(id);
        return;
      }
      setNoteRequest(null);
      selectedIdRef.current = id;
      openingUnread.current = rowsRef.current?.find(c => c.id === id)?.unreadCount ?? 0;
      arriving.current = null;
      setFirstUnread(undefined);
      setSelectedId(id);
      setFindIn(null);
      setMessages([]);
      setNotas([]);
      setEventos([]);
      setReplyTo(null);
      void refetchMessages(id);
      void refetchNotas(id);
      void refetchEventos(id);
    },
    [refetchMessages, refetchNotas, refetchEventos]
  );

  // 079 — Mensaje al que saltar, elegido en el buscador de la Bandeja.
  const [salto, setSalto] = useState<{ conversationId: string; messageId: string; nonce: number } | null>(null);
  const abrirMensaje = useCallback(
    (r: { conversationId: string; messageId: string }) => {
      setSalto({ conversationId: r.conversationId, messageId: r.messageId, nonce: Date.now() });
      if (selectedIdRef.current !== r.conversationId) select(r.conversationId);
    },
    [select]
  );
  const elegirConversacion = useCallback(
    (id: string) => {
      setSalto(null);
      select(id);
    },
    [select]
  );

  /** 026 — Saca una conversación eliminada de todo lo que esta pestaña recuerda. */
  const quitarConversacion = useCallback((id: string) => {
    setConversations((prev) => prev?.filter((c) => c.id !== id) ?? prev);
    setPending((prev) => prev.filter((p) => p.conversationId !== id));
    if (selectedIdRef.current === id) {
      setSelectedId(null);
      setMessages([]);
      setNotas([]);
      setEventos([]);
      setReplyTo(null);
    }
  }, []);

  // Enlace directo desde Contactos/Pipeline: /inbox?contact=<id>
  const contactParam = searchParams.get("contact");
  const dealParam = searchParams.get("negocio");
  // 056 — Al tocar un aviso del sistema: /inbox?conversation=<id>. Se aplica
  // una vez por aviso; si no, cada refresco de la lista volvería a saltar ahí.
  const messageParam = searchParams.get("message");
  const recoveryParam = searchParams.get("retomada");
  useEffect(() => {
    if (!canOperateInbox || !conversationParam || !recoveryParam) return;
    const controller = new AbortController();
    const query=new URLSearchParams({id:recoveryParam});
    void fetch("/api/conversations/"+encodeURIComponent(conversationParam)+"/recovery?"+query,{
      signal:controller.signal,cache:"no-store",
    }).then(async(response)=>{
      if (!response.ok || controller.signal.aborted) return;
      const {draft: text}=await response.json();
      if (!controller.signal.aborted && typeof text==="string")
        setDraft({conversationId:conversationParam,text,nonce:Date.now(),append:true,recovery:recoveryParam});
    }).catch(()=>{});
    return ()=>controller.abort();
  },[canOperateInbox,conversationParam,recoveryParam]);
  useEffect(() => {
    if (conversationParam && messageParam) abrirMensaje({conversationId:conversationParam,messageId:messageParam});
  }, [conversationParam,messageParam,abrirMensaje]);
  const portal=usePortalFeed();
  const portalParam=searchParams.get("portal");
  const openedPortal=useRef<string|null>(null);
  useEffect(()=>{
    if(!portalParam){openedPortal.current=null;return}
    if(openedPortal.current===portalParam)return;
    const item=portal.rows.find(r=>r.id===portalParam);
    if(item){openedPortal.current=portalParam;setSelectedId(null);setEmail(portalItem(item))}
  },[portalParam,portal.rows]);
  const portalSelected=email?.portal && portal.rows.find(r=>r.id===email.id);
  const mailAccount = searchParams.get("emailAccount"), mailThread = searchParams.get("emailThread"), mailProof = searchParams.get("emailProof");
  useEffect(() => {
    const account = emailAccounts.find(a=>isEmailPlatform(a.platform)&&a.accountId===mailAccount);
    if (!account || !mailThread || !mailProof) return;
    setSelectedId(null);
    setEmail({account,id:mailThread,proof:mailProof,key:JSON.stringify([account.accountId,mailThread]),name:"Conversa de e-mail",preview:""});
  }, [emailAccounts,mailAccount,mailThread,mailProof]);
  const [pedida, setPedida] = useState<string | null>(null);
  useEffect(() => setPedida(conversationParam), [conversationParam]);
  useEffect(() => {
    const alPedir = (e: Event) => setPedida((e as CustomEvent<string>).detail);
    window.addEventListener(EVENTO_ABRIR_CONVERSACION, alPedir);
    return () => window.removeEventListener(EVENTO_ABRIR_CONVERSACION, alPedir);
  }, []);
  useEffect(() => {
    if (!pedida || !conversations?.some((c) => c.id === pedida)) return;
    setPedida(null);
    if (selectedIdRef.current !== pedida) select(pedida);
  }, [pedida, conversations, select]);
  const openedContact = useRef<string | null>(null);
  useEffect(() => {
    if (!contactParam) { openedContact.current = null; return; }
    if (openedContact.current === contactParam) return;
    const match = conversations?.find((c) => c.contact.id === contactParam);
    if (match) {
      openedContact.current = contactParam;
      select(match.id);
      if (dealParam) togglePanel(true);
    }
  }, [contactParam, dealParam, conversations, select, togglePanel]);

  function refreshChangedMessage({ conversationId }: { conversationId: string }) {
    if (selectedIdRef.current === conversationId) void refetchMessages(conversationId);
    void refetchJunta(conversationId);
  }

  useEvents({
    onRegistrationCompleted: ({contactId, conversationId}) => {
      const active = selectedIdRef.current;
      if (active && (conversationId === active || conversations?.some(c => c.id === active && c.contact.id === contactId))) {
        setRegistrationRev(v => v + 1);
        setDetailRev(v => v + 1);
        void refetchNotas(active);
      }
      void refetchJunta();
    },
    onAssignmentChanged: ({email}) => {
      if (email) { mail.refresh(); return; }
      void refetchJunta();
      const active = selectedIdRef.current;
      if (active) {
        void refetchMessages(active);
        void refetchNotas(active);
        void refetchEventos(active);
        setDetailRev(value => value + 1);
      }
    },
    onMessageChanged: refreshChangedMessage,
    // 050 — Se relee la lista: `puedeBorrar` depende de quién mira.
    onNoteNew: ({ conversationId }) => {
      if (selectedIdRef.current === conversationId) void refetchNotas(conversationId);
    },
    onNoteDeleted: ({ conversationId, noteId }) => {
      if (selectedIdRef.current === conversationId) {
        setNotas((prev) => prev.filter((n) => n.id !== noteId));
      }
    },
    onMessageNew: ({ conversationId, message }) => {
      if (selectedIdRef.current === conversationId) {
        const m = message as MessageDto;
        arriving.current?.set(m.id, m);
        setMessages((prev) =>
          prev.some((x) => x.id === m.id) ? prev : [...prev, m]
        );
        if (m.direction === "in" && openingUnread.current === null) markRead(conversationId);
      }
      void refetchJunta(conversationId);
      if(selectedIdRef.current===conversationId) setDetailRev((v) => v + 1);
    },
    // 072 — Una reacción nueva (del cliente o de alguien del equipo).
    onReactionUpdated: ({ conversationId, messageId, reactions }) => {
      if (selectedIdRef.current !== conversationId) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId ? { ...m, reactions: reactions as ReaccionDto[] } : m
        )
      );
    },
    // 074 — El cliente (o el negocio desde el teléfono) editó un mensaje.
    onMessageUpdated: ({ conversationId, messageId, text, caption, editedAt, originalText }) => {
      void refetchJunta(conversationId); // la vista previa de la lista puede ser ese mensaje
      if (selectedIdRef.current !== conversationId) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? {
                ...m,
                text,
                media: caption !== null && m.media ? { ...m.media, caption } : m.media,
                editedAt,
                originalText,
              }
            : m
        )
      );
    },
    onMessageMedia: ({ conversationId, messageId, media }) => {
      if (selectedIdRef.current !== conversationId) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId ? { ...m, media: media as MessageDto["media"] } : m
        )
      );
    },
    onMessageStatus: ({ conversationId, messageId, status, error }) => {
      if (selectedIdRef.current !== conversationId) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? {
                ...m,
                status: status as MessageDto["status"],
                error: error ?? null,
              }
            : m
        )
      );
    },
    onConversationUpdated: ({conversation}) => {
      const id=changedId(conversation);
      void refetchJunta(id);
      if(id && selectedIdRef.current!==id)return;
      // 054 — Cambió la etapa o la IA: el hilo pinta el evento en vivo.
      if (selectedIdRef.current) void refetchEventos(selectedIdRef.current);
      // El agente movió de etapa o cambió el handoff: refresca el panel en vivo.
      setDetailRev((v) => v + 1);
    },
    onConversationDeleted: ({ conversationId }) => {
      // 026: la eliminó alguien del equipo (o esta misma pestaña). Se quita
      // ya, sin esperar al refetch, para que nadie le escriba a un hilo que
      // no existe.
      quitarConversacion(conversationId);
      void refetchJunta();
    },
    onReconnect: () => {
      setRegistrationRev(v => v + 1);
      if (selectedIdRef.current) void refetchNotas(selectedIdRef.current);
      // Catch-up tras reconexión (contrato sse.md): refetch completo.
      void refetchJunta();
      if (selectedIdRef.current) {
        void refetchMessages(selectedIdRef.current);
        void refetchEventos(selectedIdRef.current);
      }
      setDetailRev((v) => v + 1);
    },
  });

  const inboxRoot = useInboxViewport(activeKey, panelOpen || shop.drawer);
  const groupDirectory = useGroupParticipants(selected?.group ? selected.id : undefined, messages);
  const assignment = selected && <Assignment id={selected.id} owner={selected.assigneeId} team={team} fullWidth refresh={() => void refetchJunta()} />;
  const visibility = selected && canManageAccess ? <ConversationAccess id={selected.id} team={team} group={selected.group} /> : null;

  /**
   * Hilo visible = lo confirmado + lo que aún viaja. El mensaje real puede
   * llegar por refetch o por SSE antes de que retiremos el provisional, así
   * que cada pendiente se empareja con UN mensaje real (no por texto suelto:
   * mandar "hola" dos veces seguidas no debe borrar la segunda burbuja).
   */
  // 072 — Reaccionar como equipo ("" la quita). Devuelve el motivo si falla.
  const reaccionar = useCallback(
    async (m: MessageDto, emoji: string): Promise<string | null> => {
      const res = await fetch(
        `/api/conversations/${m.conversationId}/messages/${m.id}/reaction`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ emoji }),
        }
      ).catch(() => null);
      if (!res) return "Sem conexão com o servidor";
      const data = (await res.json().catch(() => null)) as {
        reactions?: ReaccionDto[];
        error?: { message?: string };
      } | null;
      if (!res.ok) return data?.error?.message ?? "Não foi possível enviar a reação";
      setMessages((prev) =>
        prev.map((x) => (x.id === m.id ? { ...x, reactions: data?.reactions ?? [] } : x))
      );
      return null;
    },
    []
  );

  const thread = useMemo(() => {
    const propios = pending.filter((p) => p.conversationId === selectedId);
    if (propios.length === 0) return messages;
    const emparejados = new Set<string>();
    const visibles = propios.filter((p) => {
      const real = messages.find(
        (m) =>
          !emparejados.has(m.id) &&
          m.direction === "out" &&
          m.text === p.text &&
          Date.parse(m.createdAt) >= Date.parse(p.createdAt) - 60_000
      );
      if (real) emparejados.add(real.id);
      return !real;
    });
    if (visibles.length === 0) return messages;
    return [
      ...messages,
      ...visibles.map<MessageDto>((p) => ({
        id: p.id,
        conversationId: p.conversationId,
        direction: "out",
        type: "text",
        text: p.text,
        status: "pending",
        error: null,
        aiGenerated: false,
        origin: "operator",
        media: null,
        quotable: false,
        replyTo: p.replyTo,
        createdAt: p.createdAt,
      })),
    ];
  }, [messages, pending, selectedId]);

  /**
   * El compositor NO espera a que esto termine: limpia su campo al instante y
   * aquí se pinta la burbuja "enviando". Si el envío falla, la burbuja se
   * retira y el error vuelve al compositor, que devuelve el texto — un mensaje
   * jamás se pierde en silencio.
   */
  const sendText = useCallback(
    async (text: string, cita: MessageDto | null = null, groupMentions?: GroupMention[], shopShareId?: string): Promise<string | null> => {
      const conversationId = selectedIdRef.current;
      if (!conversationId) return "Nenhuma conversa selecionada";

      const recoveryDraftId = draft?.conversationId===conversationId && draft.recovery===recoveryParam ? draft.recovery : undefined;
      // O texto editado segue inteiro no envio. O servidor registra uma única origem por mensagem.
      const recovery = shopShareId ? undefined : recoveryDraftId;
      const tmpId = `tmp_${++tmpSeq.current}`;
      setPending((prev) => [
        ...prev,
        {
          id: tmpId,
          conversationId,
          text,
          replyTo: cita ? citaDe(cita) : null,
          createdAt: new Date().toISOString(),
        },
      ]);
      const drop = () => setPending((prev) => prev.filter((p) => p.id !== tmpId));

      const run = async (): Promise<string | null> => {
        const res = await fetch(`/api/conversations/${conversationId}/messages`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(
            { text, replyToMessageId: cita?.id, recoveryId:recovery, groupMentions, shopShareId }
          ),
        }).catch(() => null);
        if (!res) {
          drop();
          return "Sem conexão com o servidor";
        }
        if (!res.ok) {
          const data = (await res.json().catch(() => null)) as {
            error?: { message?: string; code?: string };
          } | null;
          if (recovery && data?.error?.code==="recovery_changed")
            setDraft(current=>current?.recovery===recovery ? null : current);
          drop();
          return data?.error?.message ?? "Não foi possível enviar a mensagem";
        }
        if (shopShareId) {
          const result = await res.json().catch(() => null) as { shopShareId?: string } | null;
          if (result?.shopShareId === shopShareId) setSentShopShare({ id: conversationId, shareId: shopShareId });
        }
        // Primero traer el mensaje real, después quitar el provisional: al
        // revés, la burbuja parpadearía.
        if (recoveryDraftId) setDraft(current=>current?.recovery===recoveryDraftId ? null : current);
        await refetchMessages(conversationId);
        drop();
        void refetchConversations(conversationId);
        return null;
      };

      const queued = sendQueue.current.then(run, run);
      sendQueue.current = queued.catch(() => null);
      return queued;
    },
    [draft, recoveryParam, refetchMessages, refetchConversations, setSentShopShare]
  );

  const patchConversation = useCallback(
    async (patch: {
      aiEnabled?: boolean;
      reactivate?: boolean;
      pauseFor?: "1h" | "manana" | "indefinida";
    }) => {
      if (!selectedIdRef.current) return;
      await fetch(`/api/conversations/${selectedIdRef.current}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(patch),
      }).catch(() => null);
      void refetchConversations();
    },
    [refetchConversations]
  );

  /** 026 — Devuelve el mensaje de error, o null si la conversación ya no existe. */
  const deleteConversation = useCallback(
    async (alsoContact: boolean): Promise<string | null> => {
      const id = selectedIdRef.current;
      if (!id) return "Nenhuma conversa selecionada";
      const res = await fetch(
        `/api/conversations/${id}${alsoContact ? "?contacto=1" : ""}`,
        { method: "DELETE" }
      ).catch(() => null);
      if (!res) return "Sem conexão com o servidor";
      // 404 = otra persona la eliminó primero: para quien lo pidió, ya está.
      if (!res.ok && res.status !== 404) {
        const data = (await res.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        return data?.error?.message ?? "Não foi possível excluir a conversa";
      }
      quitarConversacion(id);
      void refetchConversations();
      return null;
    },
    [quitarConversacion, refetchConversations]
  );

  const hasThread = Boolean(selected || email);
  const connectedCount = connected ? connected.channels.length + connected.mailboxes.length : 0;
  const goBack = () => {
    const row = inboxRoot.current?.querySelector<HTMLElement>('[data-lista-chats] [aria-current="true"]');
    setSelectedId(null);
    setEmail(null);
    if (email?.portal && portalParam) window.history.replaceState(null,"","/inbox");
    requestAnimationFrame(() => row?.focus({preventScroll:true}));
  };
  const backToList = () => {
    if (compact && matchMedia(phoneMedia).matches) toggleList();
    goBack();
  };
  const handleList = () => {
    if (compact && hasThread && matchMedia(phoneMedia).matches) goBack();
    toggleList();
  };

  return (
    // 061 · D3 — En escritorio, la lista, el hilo y el panel son tarjetas
    // separadas sobre el marco.
    <InboxPhotos><CareContext.Provider value={{members,info}}>
    <div ref={inboxRoot} data-thread={hasThread ? "open" : undefined}
      data-compact={compact} data-focus={focus} className={cn("wp-inbox",view.workspace)}>
      <div className={view.top} inert={drawer}>
        <div>
          <h1>Caixa de entrada</h1>
          <p>{connectedCount > 0 && <span aria-hidden />}
            {!connected ? "Conversas e mensagens" : connectedCount === 1 ? "1 canal conectado"
              : connectedCount > 0 ? `${connectedCount} canais conectados` : "Nenhum canal conectado"}
          </p>
        </div>
        <div className={view.actions}>
          <TeamLink />
          <SupportLink />
          {hasThread && <Button type="button" variant="outline" aria-pressed={focus}
            onClick={toggleFocus} className="hidden md:inline-flex">
            {focus ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            {focus ? "Sair do foco" : "Modo foco"}
          </Button>}
          {canOperateInbox && connected && <NewConversation expanded comments={instagramComments}
            numbers={connected.channels.includes("whatsapp") ? connected.numbers ?? [] : []}
            instagram={!!connected.instagramDirectory} conversations={conversations ?? []}
            onStarted={async id=>{await refetchConversations(); elegirConversacion(id);}} />}
        </div>
      </div>
      <div className={view.columns} data-shop={shop.open}>
      <section className={view.list} inert={drawer} aria-label="Lista de conversas">
        {fijar.error && (
          <p data-aviso-fijar role="status" className="border-b px-4 py-2.5 text-xs text-danger-text">
            {fijar.error}
          </p>
        )}
        <ConversationList compact={compact} onToggleCompact={handleList} hideNewConversation
          onConnectedChange={setConnected} showCommunity={showCommunity}
          conversations={conversations}
          currentMember={team.current} emails={[...mail.rows,...social.rows,...portal.rows.map(portalItem)]} socialNotice={portal.error?"Falha ao atualizar o portal. Tentaremos novamente.":social.notice} portalMore={portal.more} emailAccounts={emailAccounts} emailSelected={email?.key}
          emailBoxes={mail.boxes} loadEmail={mail.load}
          onEmail={t=>{setSelectedId(null);setEmail(t)}}
          channels={channels}
          instagramComments={instagramComments}
          selectedId={selectedId}
          onSelect={elegirConversacion}
          onStarted={canOperateInbox ? async id=>{await refetchConversations(); elegirConversacion(id);} : undefined}
          onTogglePin={(c) => void fijar.toggle(c)}
          onSeeded={() => void refetchConversations()}
          onOpenMessage={abrirMensaje}
        />
      </section>

      <section className={view.chat} inert={drawer} aria-label="Conversa">
        {email?.portal ? portalSelected?<PortalThread key={email.key} row={portalSelected} back={backToList}/>:<button onClick={backToList}>Solicitação indisponível · Voltar</button> : email?.social ? <SocialThread key={email.key} box={social} row={social.rows.find(t=>t.key===email.key)??email} back={backToList}/> :
        email && !isEmailPlatform(email.account.platform) ? <Thread key={email.key} channel={brandForAccount(email.account.platform)} accountId={email.account.accountId} thread={mail.rows.find(t=>t.key===email.key)??email} refreshList={mail.refresh} onBack={backToList} /> :
        email ? <Thread assignment={<Assignment key={email.key} team={team} id={email.id} owner={(mail.rows.find(t=>t.key===email.key) ?? email).assigneeId}
          email={{accountId:email.account.accountId,proof:email.proof}} refresh={mail.refresh}/>} agenda={agenda} key={email.key} accountId={email.account.accountId} thread={mail.rows.find(t=>t.key===email.key) ?? email} onArchived={()=>{const current=mail.rows.find(t=>t.key===email.key) ?? email;mail.setArchived(current,!current.archived);backToList(); mail.refresh();}} onDeleted={canDelete ? at => { mail.remove(email, at); backToList(); mail.refresh(); } : undefined} refreshList={mail.refresh} onBack={backToList} /> : selected ? (
          <>
            <header className={chatHeader+" flex-wrap"}>
              <div className="wp-contact-row flex min-w-0 flex-1 items-center gap-1">
              {/* Volver a la lista: en móvil el hilo ocupa toda la pantalla. */}
              <button
                onClick={backToList}
                aria-label="Voltar para as conversas"
                className="crm-band-button inline-flex size-10 items-center justify-center shrink-0 rounded-md p-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"
              >
                <ChevronLeft className="h-5 w-5" strokeWidth={1.8} />
              </button>
              <ConversationContactIdentity conversation={selected} order={shop.indicator} />
              </div>
              <div className="wp-contact-actions ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1">
              <CareDetails key={selected.id} conversation={selected} messages={thread??[]} details={()=>{shop.close();togglePanel(true)}}/>
              {canOperateInbox && <div className="chat-complete hidden xl:block">
                <ArchiveAction key={selected.id} compact target={{conversationId:selected.id}}
                  archived={selected.archived} onDone={()=>{setSelectedId(null);void refetchConversations();}} />
              </div>}
              <button type="button" ref={searchButton} aria-label="Buscar nesta conversa"
                title="Buscar nesta conversa" aria-expanded={findIn === selected.id}
                className="crm-band-button inline-flex size-9 shrink-0 items-center justify-center"
                onClick={() => setFindIn(findIn === selected.id ? null : selected.id)}>
                <Search size={16} aria-hidden />
              </button>
              <ConversationSoundButton id={selected.id} />
              <PinHeaderButton
                pinned={Boolean(selected.pinnedAt)}
                onToggle={() => void fijar.toggle(selected)}
              />
              {(!panelOpen || shop.open) && (
                <button
                  onClick={() => { shop.close(); togglePanel(true); }}
                  ref={showDetails} aria-label="Mostrar detalhes" aria-controls="conversation-details"
                  className="crm-band-button inline-flex items-center justify-center max-md:size-10 shrink-0 rounded-full border p-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <PanelRightOpen className="h-4 w-4" strokeWidth={1.7} />
                </button>
              )}
              </div>
            </header>
            {findIn === selected.id && <ThreadSearch key={"find-" + selected.id} messages={messages}
              onJump={message => abrirMensaje({conversationId:selected.id,messageId:message.id})}
              onClose={() => { setFindIn(null); searchButton.current?.focus(); }} />}
            <Composer
              dealContext={dealContext?.conversation === selected.id ? dealContext : undefined}
              // 028: uno por conversación. Sin la llave, el borrador, el adjunto
              // elegido y el panel abierto pasaban a la siguiente conversación.
              // 043: el hilo va dentro (la zona donde se suelta una imagen es
              // la conversación entera), así que la llave también lo reinicia
              // a él: el aviso «Imagen reenviada a…» no pasa a otra.
              key={selected.id}
              conversation={selected}
              shop={shop.editor}
              commercialActions={canReply && !selected.group ? {
                orders: shop.share,
                billing: canBill && canSendBill && selected.channel === "whatsapp" ? () => openCommercial("billing") : undefined,
                proposal: proposals && canSendProposal ? () => openCommercial("proposal") : undefined,
              } : undefined}
              agenda={agenda && canOperateInbox}
              copilotEnabled={canOperateInbox && !selected.group}
              onSend={sendText}
              groupDirectory={selected.group ? groupDirectory : undefined}
              canSign={canOperateInbox}
              replyTo={replyTo?.conversationId === selected.id ? replyTo : null}
              onReplyChange={setReplyTo}
              draft={draft?.conversationId === selected.id ? draft : null}
              noteRequest={noteRequest?.conversationId === selected.id ? noteRequest : null}
              onSent={() => {
                if (selectedIdRef.current)
                  void refetchMessages(selectedIdRef.current);
                void refetchConversations(selected.id);
              }}
              onNota={async (texto, mentions) => {
                const id = selected.id;
                const res = await fetch(`/api/conversations/${id}/notes`, {
                  method: "POST",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({ texto, mentions }),
                }).catch(() => null);
                if (!res?.ok) {
                  const d = (await res?.json().catch(() => null)) as { error?: { message?: string } } | null;
                  return d?.error?.message ?? "Não foi possível salvar a nota. Verifique a conexão.";
                }
                const { nota } = (await res.json()) as { nota: NotaDto };
                if (selectedIdRef.current === id) {
                  setNotas((prev) => (prev.some((n) => n.id === nota.id) ? prev : [...prev, nota]));
                }
                return null;
              }}
            >
              <MessageThread
                ticketConversation={wordpaneTickets && !selected.group ? selected.id : undefined}
                onTicketDraft={canOperateInbox && selected.windowOpen ? text=>setDraft({conversationId:selected.id,text,nonce:Date.now(),append:true}):undefined}
                whatsapp={selected.channel === "whatsapp"}
                groupNames={groupDirectory.names}
                key={selected.id}
                onSentChanged={refreshChangedMessage}
                irA={salto?.conversationId === selected.id ? salto : null}
                messages={thread}
                firstUnread={firstUnread}
                notas={notas}
                eventos={eventos}
                onBorrarNota={async (note) => {
                  const res = await fetch(`/api/conversations/${note.conversationId}/notes/${note.id}`, {
                    method: "DELETE",
                  }).catch(() => null);
                  if (!res?.ok) {
                    const data = (await res?.json().catch(() => null)) as { error?: { message?: string } } | null;
                    return data?.error?.message ?? "Não foi possível excluir a nota.";
                  }
                  if (selectedIdRef.current === note.conversationId) {
                    setNotas((previous) => previous.filter((item) => item.id !== note.id));
                  }
                  return null;
                }}
                contactName={selected.contact.name}
                // 072: reaccionar donde el canal lo permite, con la ventana
                // estándar abierta (si no, los botones dicen por qué no).
                onReact={!selected.composer.wame && canalReacciona(selected.channel) ? reaccionar : undefined}
                reaccionBloqueada={selected.windowOpen ? null : MOTIVO_VENTANA_CERRADA}
                // 039: citar solo donde el canal lo permite y se puede escribir
                // texto libre (con la ventana cerrada solo salen plantillas).
                onReply={
                  selected.composer.quoteReply && selected.windowOpen
                    ? setReplyTo
                    : undefined
                }
                // 074: pedir en texto lo que no se puede mostrar; solo donde
                // se puede escribir texto libre (ventana abierta).
                onAskPlainText={
                  selected.windowOpen
                    ? () =>
                        setDraft({
                          conversationId: selected.id,
                          text: PEDIR_EN_TEXTO,
                          nonce: Date.now(),
                        })
                    : undefined
                }
                conversations={conversations ?? []}
                onForwarded={() => {
                  if (selectedIdRef.current) void refetchMessages(selectedIdRef.current);
                  void refetchConversations();
                }}
              />
              {shop.followUp}
            </Composer>
          </>
        ) : (
          <div className="thread-bg grid flex-1 place-items-center bg-chat p-6 lg:tarjeta">
            <div className="crm-card flex max-w-xs flex-col items-center gap-3 rounded-2xl border bg-card p-6 text-center">
              <span className="grid size-11 place-items-center rounded-xl bg-brand-tint text-brand-text"><MessageSquareText size={22} aria-hidden /></span>
              <p className="text-base font-semibold tracking-tight">Selecione uma conversa para ver as mensagens</p>
            </div>
          </div>
        )}
      </section>

      {drawer && selected && (
        <button aria-label={shop.food ? "Fechar cardápio" : shop.open ? "Fechar loja" : "Fechar detalhes"} tabIndex={-1} onClick={() => shop.open ? shop.close() : togglePanel(false)}
          className="fixed inset-0 z-30 bg-overlay" />
      )}
      <section
        id="conversation-details"
        ref={panelRef}
        aria-label={shop.food ? "Cardápio na conversa" : shop.open ? "Loja na conversa" : selected?.group ? "Detalhes do grupo" : "Detalhes da conversa"}
        role={drawer ? "dialog" : undefined}
        aria-modal={drawer || undefined}
        tabIndex={-1}
        data-drawer={drawer}
        hidden={(!panelOpen && !shop.open) || !selected}
        inert={(!panelOpen && !shop.open) || !selected}
        className={view.details}
      >
        {shop.panel}
        {selected && (
          <div className="h-full min-w-0" hidden={shop.open}>
            {/* 068: `key` por conversación. Sin ella, el estado local (notas,
                borrador de la ficha, confirmación de borrado) sobrevivía al
                cambio de chat, y guardar en ese instante escribía las notas
                del contacto anterior en el nuevo. */}
            {selected.group ? <GroupDetails
              key={selected.id}
              conversation={selected}
              assignment={assignment}
              visibility={visibility}
              directory={groupDirectory}
              agenda={agenda}
              onRefresh={()=>void refetchJunta()}
              onLeave={()=>{setSelectedId(null);void refetchConversations();}}
              onClose={() => togglePanel(false)}
              onNote={canOperateInbox ? () => {
                setNoteRequest({ conversationId: selected.id });
                if (drawer || !matchMedia(panelMedia).matches) togglePanel(false);
              } : undefined}
            /> : <ContactPanel
              showMeeting={showMeeting && panelOpen && !shop.open}
              onDealContext={setDealContext}
              requestedDeal={contactParam === selected.contact.id && dealParam ? dealParam : dealContext?.conversation === selected.id ? dealContext.id : null}
              key={selected.id + ":" + (dealParam ?? "")}
              conversation={selected}
              assignment={assignment}
              visibility={visibility}
              agenda={agenda}
              customerPortal={customerPortal}
              feedback={feedback}
              legal={legal}
              purchases={shop.purchases}
              canBill={canBill}
              canViewProposals={canViewProposals}
              commercialRequest={commercialRequest}
              showBusinessRecords={showBusinessRecords}
              onAgendaSent={() => {
                void refetchMessages(selected.id);
                void refetchConversations();
              }}
              onInvoiceDraft={canOperateInbox && selected.windowOpen ? text=>{setDraft({conversationId:selected.id,text,nonce:Date.now(),append:true});togglePanel(false)}:undefined}
              registrationRev={registrationRev}
              refreshKey={detailRev}
              onPatchConversation={patchConversation}
              onArchiveChange={()=>{setSelectedId(null);void refetchConversations();}}
              onResumed={() => void refetchJunta()}
              onDeleteConversation={canDelete ? deleteConversation : undefined}
              onClose={() => togglePanel(false)}
            />}
          </div>
        )}
      </section>
      </div>
    </div>
    </CareContext.Provider></InboxPhotos>
  );
}
