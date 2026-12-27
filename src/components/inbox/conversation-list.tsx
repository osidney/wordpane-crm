"use client";
import { useRecordLinks, RecordBadges } from "@/components/record-labels";
import {Chips,LabelFilter,useLabels} from "@/components/contact-labels"
import {portalStates} from "@/lib/portal-inbox";
import {isEmailPlatform} from "@/lib/zernio-inbox";
import {interaction,waiting,labels,channelNames} from "@/lib/inbox-social";
import {brandForAccount} from "@/components/channel-badge";
import {Attendant} from "./care";

import { StageBadge } from "@/components/pipeline/stage-badge";
import { useContext, useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import styles from "./conversation-list.module.css";
import { useSearchParams } from "next/navigation";
import { NewConversation, type OutboundNumber } from "./new-conversation";
import { ChevronDown, Clock3, Headset, Inbox, Mail, Megaphone, MessagesSquare, PanelLeftClose, PanelLeftOpen, SlidersHorizontal, Search, Sparkles, X } from "lucide-react";
import type { ConversationDto } from "@/lib/types";
import { etiquetaDeOrigen, titularDeOrigen } from "@/lib/anuncios";
import { CHANNEL_LABEL, type Channel } from "@/lib/channels";
import { ChannelBadge } from "@/components/channel-badge";
import { matchesQuery } from "@/lib/search";
import { cn } from "@/lib/utils";
import { ConversationPicture, ConversationRail, UnreadBadge } from "./conversation-rail";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { emptyInboxDescription, formatTime, previewText } from "./helpers";
import { EVENTO_BORRADOR, leerBorrador } from "@/lib/borradores";
import { atajoBandeja, esCampoDeTexto, sirveEscribiendo, vecina } from "@/lib/atajos";
import { hayDialogoAbierto } from "@/components/atajos-globales";
import { etiquetaVence, porVencer } from "@/lib/filtros-bandeja";
import { fijadosPrimero } from "@/lib/fijados";
import { PinMark, PinRowButton } from "./pin-toggle";
import { ResultadosMensajes, TituloSeccion } from "./resultados-mensajes";
import { buscaEnMensajes } from "@/lib/busqueda-mensajes";
import {
  EVENTO_VER_ESPERANDO,
  estaEsperando,
  esperaInicio,
  nivelDoSla,
  minutosDeEspera,
  nivelDeEspera,
  minutosCompactos,
  textoMinutos,
} from "@/lib/esperando";
import { slaLabels, slaStatus, type SlaStatus } from "@/lib/sla";
import { useReloj } from "@/components/esperando/estado";
import { useMobileLayout } from "@/components/ui/use-mobile-layout";
import { COLOR_NIVEL, WaitingSlotContext } from "@/components/esperando/aviso-esperando";

/* Puntos de etapa: los tokens del tema, no hex copiados del tema claro —
   así siguen al acento white-label y se recalculan en oscuro. */
const STAGE_DOT: Record<string, string> = {
  Novo: "var(--text-3)",
  "Em conversa": "var(--accent)",
  Interessado: "var(--warning)",
  Cliente: "var(--success)",
  Perdido: "var(--danger)",
};
const STAGE_DOT_FALLBACK = "var(--text-3)";

/**
 * Foco por teclado de chips y selector: el anillo de `ui/button`, acento
 * sólido separado del control (el elegido ya ES del color del acento y un
 * anillo pegado se fundiría con él). El suave de los campos
 * (`ring-brand-soft`) queda a ~1.3:1 del fondo: aquí no hay borde que cambie
 * de color para compensarlo, y se veía menos que el del navegador.
 */
const FOCO_SEPARADO =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

function InboxEmptyState({
  onSeeded,
  channels,
}: {
  onSeeded: () => void;
  channels: readonly Channel[];
}) {
  const [seeding, setSeeding] = useState(false);
  const [failed, setFailed] = useState(false);

  async function seed() {
    setSeeding(true);
    const res = await fetch("/api/seed/demo", { method: "POST" }).catch(
      () => null
    );
    setSeeding(false);
    if (res?.ok) onSeeded();
    else setFailed(true);
  }

  return (
    <EmptyState
      icon={Inbox}
      className="h-full"
      title="Nenhuma conversa ainda"
      description={emptyInboxDescription(channels.map((ch) => CHANNEL_LABEL[ch]))}
      action={
        !failed && (
          <Button
            size="sm"
            variant="outline"
            disabled={seeding}
            onClick={() => void seed()}
          >
            <Sparkles className="h-4 w-4" strokeWidth={1.7} />
            {seeding ? "Carregando demonstração…" : "Carregar dados de demonstração"}
          </Button>
        )
      }
    />
  );
}

import type { InboxAccount, InboxEmail } from "@/lib/zernio-inbox";
type ConnectedChannels = { instagramDirectory?: boolean; channels: Channel[]; mailboxes: string[]; numbers?: OutboundNumber[] };

export function ConversationList({
  compact = false, onToggleCompact, hideNewConversation = false, onConnectedChange,
  currentMember, portalMore, socialNotice, emails, emailAccounts, emailSelected, emailBoxes, loadEmail, onEmail,
  conversations: conversationsProp,
  channels,
  showCommunity=false, instagramComments = false,
  selectedId,
  onSelect, onStarted,
  onSeeded,
  onTogglePin,
  onOpenMessage,
}: {
  compact?: boolean;
  onToggleCompact?: () => void;
  hideNewConversation?: boolean;
  onConnectedChange?: (data: ConnectedChannels) => void;
  currentMember: string;
  emails: InboxEmail[];
  portalMore?:()=>void; socialNotice?:string;
  emailAccounts: InboxAccount[];
  emailSelected?: string;
  emailBoxes: Record<string,{next:string|null;error?:string}>;
  loadEmail:(a:InboxAccount,cursor?:string)=>void;
  onEmail:(t:InboxEmail)=>void;
  conversations: ConversationDto[] | null;
  showCommunity?:boolean; instagramComments?: boolean;
  /** Canales encendidos en esta instancia (ADR-001). */
  channels: readonly Channel[];
  selectedId: string | null;
  onStarted?: (id:string)=>Promise<void>;
  onSelect: (id: string) => void;
  onSeeded: () => void;
  /** 070 — Fijar o desfijar el chat (de cada usuario). */
  onTogglePin?: (conversation: ConversationDto) => void;
  /** 079 — Abrir un mensaje encontrado por el buscador. Sin él, no se busca en mensajes. */
  onOpenMessage?: (r: { conversationId: string; messageId: string }) => void;
}) {
  const mobile = useMobileLayout();
  const setWaitingSlot = useContext(WaitingSlotContext);
  const [ownership,setOwnership]=useState("all");
  const matchesOwner=(id?:string|null)=>ownership==="all" || (ownership==="mine" ? id===currentMember : !id);
  const [query, setQuery] = useState("");
  // 052 (enmienda) — Dos pestañas y un botón «Filtrar» con lo demás.
  // 077 — Y «Esperando»: los clientes que esperan a una persona.
  const [filter, setFilter] = useState<"all" | "unread" | "esperando" | "postponed" | "archived" | "groups">("all");
  const [slaFilter, setSlaFilter] = useState<"all" | "unassigned" | SlaStatus>("all");
  const selectedConversation = conversationsProp?.find(conversation => conversation.id === selectedId);
  const selectedArchived = selectedConversation?.archived;
  const selectedGroup = selectedConversation?.group;
  useEffect(() => {
    if (!selectedId || selectedGroup === undefined) return;
    if (!selectedGroup) setFilter(current => current === "groups" ? "all" : current);
  }, [selectedId, selectedGroup]);
  const previousSelection = useRef<{ id: string | null; archived?: boolean }>({ id: null });
  useEffect(() => {
    const previous = previousSelection.current;
    previousSelection.current = { id: selectedId, archived: selectedArchived };
    if (selectedId && previous.id === selectedId && previous.archived && selectedArchived === false) {
      setFilter(current => current === "archived" ? "all" : current);
    }
  }, [selectedId, selectedArchived]);
  // Los minutos de espera avanzan solos; no se pide nada al servidor.
  const ahora = useReloj();
  const tabsId = useId();
  const [soloPorVencer, setSoloPorVencer] = useState(false);
  const [soloAnuncios, setSoloAnuncios] = useState(false);
  const [menuFiltros, setMenuFiltros] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const focusAfterToggle = useRef<"toggle" | "search" | null>(null);
  function fecharFiltros() {
    setMenuFiltros(false);
    menuRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }
  // El menú se cierra al hacer clic fuera o con Escape.
  useEffect(() => {
    if (!menuFiltros) return;
    const fuera = (e: MouseEvent) => {
      if (!document.querySelector("dialog[open]")&&!menuRef.current?.contains(e.target as Node)) setMenuFiltros(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape"&&!document.querySelector("dialog[open]")) fecharFiltros();
    };
    document.addEventListener("mousedown", fuera);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", fuera);
      document.removeEventListener("keydown", escape);
    };
  }, [menuFiltros]);
  const tagData=useLabels(),[tag,setTag]=useState("");
  const records=useRecordLinks("conversation",(conversationsProp??[]).map(c=>c.id).sort());
  const [stage, setStage] = useState<string>("all");
  const [connected, setConnected] = useState<ConnectedChannels>({channels: [], mailboxes: []});
  useEffect(() => {
    const controller = new AbortController();
    let loading = false;
    async function refresh() {
      if (loading || document.visibilityState !== "visible") return;
      loading = true;
      try {
        const response = await fetch("/api/inbox/connected-channels", {cache:"no-store", signal:controller.signal});
        if (!response.ok) return;
        const data = await response.json();
        if (!controller.signal.aborted) {
          setConnected(data);
          onConnectedChange?.(data);
        }
      } catch { /* A próxima atualização consulta novamente. */ }
      finally { loading = false; }
    }
    void refresh();
    const timer = setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => { controller.abort(); clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [onConnectedChange]);
  const params = useSearchParams();
  const [inbox,setInbox]=useState<string>(() => {
    const channel = params.get("canal");
    return channel === "portal" ? "portal" : channels.find(c => c === channel) ?? "all";
  });
  const [kind,setKind]=useState("all");
  const kinds:Record<string,string>={all:"Todas as interações",...(emails.some(e=>e.portal)?{portal:"Solicitações do portal"}:{}),message:"Mensagens",direct:"Directs",comments:"Comentários",mentions:"Menções",reviews:"Avaliações",email:"E-mails"};
  const showEmail = emailAccounts.some(a=>isEmailPlatform(a.platform));
  const accountChannel=(a:InboxAccount)=>isEmailPlatform(a.platform)?"email":a.platform;
  const allConversations = conversationsProp ?? [];
  const choices=[...new Set<string>([...connected.channels,...allConversations.map(c => c.channel),...emailAccounts.map(accountChannel),...emails.map(e=>accountChannel(e.account))])];
  const badge=inbox==="facebook"?"facebook":brandForAccount(inbox);
  const inputRef = useRef<HTMLInputElement>(null);
  const compactRail = compact && !!onToggleCompact;
  function toggleList() {
    focusAfterToggle.current = "toggle";
    onToggleCompact?.();
  }
  useEffect(() => {
    if (compactRail) setMenuFiltros(false);
    const target = focusAfterToggle.current;
    focusAfterToggle.current = null;
    if (target === "search") inputRef.current?.focus();
    if (target === "toggle") toggleRef.current?.focus({ preventScroll: true });
  }, [compactRail]);
  // 077 — El cintillo y el aviso abren «Esperando» con `?vista=esperando` o,
  // si la Bandeja ya está abierta, con un evento. Se quitan los filtros: lo
  // que se ve tiene que ser lo mismo que contó el cintillo.
  const vista = params.get("vista");
  const slaParam = params.get("sla");
  useEffect(() => {
    const verEsperando = () => {
      setOwnership("all");
      setFilter("esperando");
      setSlaFilter(slaParam === "vencido" ? "overdue" : "all");
      setStage("all");setTag("");
      setSoloPorVencer(false);
      setSoloAnuncios(false);
      setInbox("all");setKind("all");
      if (inputRef.current) inputRef.current.value = "";
      setQuery("");
    };
    if (vista === "esperando") verEsperando();
    window.addEventListener(EVENTO_VER_ESPERANDO, verEsperando);
    return () => window.removeEventListener(EVENTO_VER_ESPERANDO, verEsperando);
  }, [vista, slaParam]);
  // 055 · D3 — Alt+J / Alt+K recorren la lista en el orden que se ve (con los
  // filtros puestos) y «/» lleva al buscador. Se lee lo visible por ref: el
  // oyente se pone una vez.
  const visibleRef = useRef<(ConversationDto | InboxEmail)[]>([]);
  const selectedRef = useRef<string | null>(null);
  selectedRef.current = emailSelected ?? selectedId;
  const callbacks = useRef({ onSelect, onEmail, onToggleCompact });
  callbacks.current = { onSelect, onEmail, onToggleCompact };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const atajo = atajoBandeja(e);
      if (atajo !== "siguiente" && atajo !== "anterior" && atajo !== "buscar") return;
      if (!sirveEscribiendo(atajo) && esCampoDeTexto(e.target)) return;
      if (hayDialogoAbierto()) return;
      e.preventDefault();
      if (atajo === "buscar") {
        if (compactRail) {
          focusAfterToggle.current = "search";
          callbacks.current.onToggleCompact?.();
        } else inputRef.current?.focus();
        return;
      }
      const keys = visibleRef.current.map(row => "account" in row ? row.key : row.id);
      const id = vecina(keys, selectedRef.current, atajo === "siguiente" ? 1 : -1);
      if (id === null) return;
      const row = visibleRef.current[keys.indexOf(id)];
      if (row && "account" in row) callbacks.current.onEmail(row);
      else callbacks.current.onSelect(id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [compactRail]);
  // 051 — La lista se repinta cuando un borrador aparece, cambia o se va.
  const [, setBorradores] = useState(0);
  useEffect(() => {
    const avisar = () => setBorradores((v) => v + 1);
    window.addEventListener(EVENTO_BORRADOR, avisar);
    return () => window.removeEventListener(EVENTO_BORRADOR, avisar);
  }, []);

  /**
   * Rescate de lo tecleado ANTES de que hidratara el JS. La caja se pinta en
   * el HTML del servidor, así que se puede escribir en ella mientras carga la
   * página; al montar, React la dejaba vacía y esas pulsaciones se perdían en
   * silencio (el usuario veía la lista entera "sin filtrar"). Por eso el input
   * es NO controlado: el DOM manda y aquí solo adoptamos su valor.
   */
  useEffect(() => {
    const typed = inputRef.current?.value ?? "";
    if (typed) setQuery(typed);
  }, []);

  const groupsOnly = filter === "groups";
  const archivedOnly = filter === "archived";
  const loading = conversationsProp === null;
  const inStatus = (conversation: ConversationDto) => filter === "postponed"
    ? Boolean(conversation.postponedUntil)
    : !conversation.postponedUntil && Boolean(conversation.archived) === archivedOnly;
  const groups = allConversations.filter(conversation =>
    conversation.group && !conversation.archived && !conversation.postponedUntil && matchesQuery(query, { text: [conversation.contact.name], phone: null })
  ).sort((a, b) => (Date.parse(b.lastMessageAt ?? "") || 0) - (Date.parse(a.lastMessageAt ?? "") || 0));
  const conversations = allConversations.filter(inStatus);
  const scopedEmails = groupsOnly || filter === "postponed" ? [] : emails.filter((email) => Boolean(email.archived) === archivedOnly);

  // Solo NOMBRE y TELÉFONO, como cualquier filtro de contactos. Antes también
  // miraba el preview, y como el agente nombra al dueño en sus propios
  // mensajes, buscar ese nombre devolvía media bandeja. Encima era una
  // búsqueda de mensajes a medias: solo el último de cada hilo, no el historial.
  const searched = allConversations.filter(
    (c) =>
      matchesQuery(query, {
        text: [c.contact.name],
        phone: c.group ? null : c.contact.phone,
      }) && (stage === "all" || c.stageName === stage)
  );
  // La bandeja elegida es el filtro de AFUERA: "Todas" y "No leídas" cuentan
  // dentro de ella, no sobre la suma de los dos canales.
  const inInbox =
    searched.filter(c=>(inbox==="all"||c.channel===inbox)&&(kind==="all"||kind===(c.channel==="whatsapp"||c.channel==="telegram"?"message":"direct")));
  const inboxCount = (ch: Channel) =>
    searched.filter((c) => c.channel === ch && inStatus(c)).length;
  // 018: las que abrió un anuncio (o una publicación con botón de WhatsApp).
  const deAnuncios = inInbox.filter((c) => c.anuncio !== null);
  // 052 — A la ventana le quedan 2 h o menos.
  const venciendo = inInbox.filter(porVencer);
  // Lo del menú «Filtrar» se aplica antes de las pestañas: «Todas» y «No
  // leídas» cuentan dentro de lo filtrado.
  const filtrado = inInbox.filter(
    (c) => (!tag||tagData.links[c.contact.id]?.includes(tag)||records?.links.get(c.id)?.includes(tag)) && matchesOwner(c.assigneeId) && (!soloPorVencer || porVencer(c)) && (!soloAnuncios || c.anuncio !== null)
  );
  const active = filtrado.filter((conversation) => !conversation.archived && !conversation.postponedUntil);
  const archived = filtrado.filter((conversation) => conversation.archived && !conversation.postponedUntil);
  const postponed = filtrado
    .filter((conversation) => Boolean(conversation.postponedUntil))
    .sort((a, b) => Date.parse(a.postponedUntil!) - Date.parse(b.postponedUntil!));
  const unreadCount = active.filter((c) => c.unreadCount > 0).length;
  // 070 — Los fijados del usuario arriba, en cualquier pestaña y filtro.
  // 077 — La misma regla que el cintillo, de la que más lleva a la que menos
  // (aquí los fijados no suben: manda quién lleva más esperando).
  const esperando = active
    .filter((c) => estaEsperando(c, ahora))
    .sort((a, b) => {
      if (a.sla && b.sla) return Date.parse(a.sla.dueAt) - Date.parse(b.sla.dueAt);
      return Date.parse(esperaInicio(a) ?? "") - Date.parse(esperaInicio(b) ?? "");
    });
  const slaAvailable = conversationsProp?.some(chat => chat.sla !== undefined);
  const waitingForDisplay = !slaAvailable || slaFilter === "all" ? esperando : esperando.filter(chat =>
    chat.sla && (slaFilter === "unassigned" ? !chat.assigneeId : slaStatus(chat.sla, ahora) === slaFilter));
  const visible = groupsOnly ? fijadosPrimero(groups) : archivedOnly ? fijadosPrimero(archived) :
    filter === "postponed" ? postponed :
    filter === "esperando"
      ? waitingForDisplay
      : fijadosPrimero(filter === "unread" ? active.filter((c) => c.unreadCount > 0) : active);
  const mailRows = !tag && stage==="all" && !soloPorVencer && !soloAnuncios
    ? emails.filter(t=>(kind==="all"||interaction(t)===kind)&&(inbox==="all"||inbox===accountChannel(t.account))&&matchesOwner(t.assigneeId) && matchesQuery(query,{text:[t.name,t.subject ?? "",t.preview,t.account.name,t.social?.caption??""],phone:null})) : [];
  const unreadComments = emails.filter(t=>t.social?.section==="comments"&&t.unread&&!t.archived&&(inbox==="all"||inbox===accountChannel(t.account))).length;
  const activeMail = mailRows.filter(t=>!t.archived);
  const archivedMail = mailRows.filter(t=>t.archived);
  const awaitingSocial=activeMail.filter(waiting);
  const shownMail = groupsOnly ? [] : archivedOnly ? archivedMail : activeMail.filter(t=>(filter==="esperando" && (slaFilter==="all"||(slaFilter==="unassigned"&&(!t.portal||!t.assigneeId))) && waiting(t))||filter==="all" || (filter==="unread" && t.unread));
  const combined: (InboxEmail | ConversationDto)[] = [...visible,...shownMail];
  if(shownMail.length || visible.some(c=>c.group)) combined.sort((a,b)=>{
    const pin=(x:InboxEmail|ConversationDto)=>"pinnedAt" in x && x.pinnedAt ? 1 : 0;
    const time=(x:InboxEmail|ConversationDto)=>Date.parse(("account" in x ? x.time : x.lastMessageAt) ?? "") || 0;
    if(pin(a)&&pin(b))return 0;
    return filter==="esperando"?("account" in a ? ("account" in b ? time(a)-time(b) : 1) : "account" in b ? -1 : 0):pin(b)-pin(a) || time(b)-time(a);
  });
  visibleRef.current = combined;
  const pestanas: { id: typeof filter; label: string; count: number }[] = [
    { id: "all", label: "Todas", count: active.length + activeMail.length },
    { id: "unread", label: "Não lidas", count: unreadCount + activeMail.filter(t=>t.unread).length },
    { id: "esperando", label: "Aguardando", count: esperando.length+awaitingSocial.length },
    { id: "postponed", label: "Adiadas", count: postponed.length },
    { id: "archived", label: "Fechadas", count: archived.length + archivedMail.length },
    { id: "groups", label: "Grupos", count: groups.length },
  ];
  const primary=pestanas.slice(0,3);
  const queue=pestanas.slice(3).find(t=>t.id===filter);
  function navigateTabs(event: ReactKeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    let next: number;
    switch (event.key) {
      case "ArrowLeft": next = (index - 1 + primary.length) % primary.length; break;
      case "ArrowRight": next = (index + 1) % primary.length; break;
      case "Home": next = 0; break;
      case "End": next = primary.length - 1; break;
      default: return;
    }
    const tab = primary[next];
    if (!tab) return;
    event.preventDefault();
    setFilter(tab.id);
    document.getElementById(tabsId + "-" + tab.id)?.focus();
  }

  const nFiltros = Number(!!tag)+ Number(kind!=="all")+Number(inbox!=="all")+Number(!!queue)+Number(ownership!=="all") + (stage !== "all" ? 1 : 0) + (soloPorVencer ? 1 : 0) + (soloAnuncios ? 1 : 0);
  function limpiarFiltros() {setTag("");
    setKind("all");setInbox("all");if(queue)setFilter("all");
    setOwnership("all");
    setStage("all");
    setSoloPorVencer(false);
    setSoloAnuncios(false);
  }
  // Con un solo canal encendido no hay bandejas que distinguir: ni marca en
  // los renglones ni filtro. La pantalla queda exactamente como antes de 014.
  const enMensajes = (groupsOnly || (inbox==="all" && kind==="all")) && onOpenMessage !== undefined && buscaEnMensajes(query);

  // Etapas presentes en la bandeja, en el orden en que llegan del pipeline.
  const stages: string[] = [];
  for (const c of conversations) {
    if (c.stageName && !stages.includes(c.stageName)) stages.push(c.stageName);
  }

  function clearQuery() {
    if (inputRef.current) inputRef.current.value = "";
    setQuery("");
    inputRef.current?.focus();
  }

  const toggleLabel = compactRail ? "Expandir conversas" : "Minimizar conversas";
  const filtered = !!query || nFiltros > 0 || filter !== "all";
  const toggle = onToggleCompact && (
    <button
      ref={toggleRef}
      type="button"
      onClick={toggleList}
      aria-label={toggleLabel}
      title={toggleLabel}
      aria-expanded={!compactRail}
      className={styles.fold}
      data-filtered={compactRail && filtered || undefined}
    >
      {compactRail ? <PanelLeftOpen size={17} aria-hidden /> : <PanelLeftClose size={17} aria-hidden />}
      {compactRail && filtered && <span className="sr-only">Filtros ativos</span>}
    </button>
  );
  if (compactRail) {
    return (
      <ConversationRail
        items={combined}
        selectedId={emailSelected ?? selectedId}
        onSelect={onSelect}
        onEmail={onEmail}
        loading={loading}
        toggle={toggle}
        filtered={filtered}
        onExpand={toggleList}
      />
    );
  }

  return (
    <section aria-labelledby="inbox-list-title" className={styles.list}>
      <header className={styles.header}>
        <div className={styles.masthead}>
          <h2 id="inbox-list-title">Conversas</h2>
          <span className={styles.total}>{combined.length}</span>
          <div className={cn(styles.actions, "ml-auto flex shrink-0 items-center gap-1")}>
          {onStarted && !hideNewConversation && <NewConversation comments={instagramComments} numbers={connected.channels.includes("whatsapp") ? connected.numbers ?? [] : []} instagram={!!connected.instagramDirectory}
            conversations={conversationsProp ?? []} onStarted={onStarted} />}
          <div ref={menuRef} className="shrink-0">
            <button
              type="button"
              onClick={() => setMenuFiltros((v) => !v)}
              aria-expanded={menuFiltros}
              aria-haspopup="dialog"
              aria-label={nFiltros > 0 ? `Filtrar · ${nFiltros}` : "Filtrar"}
              title="Filtrar"
              className={cn(
                "flex items-center gap-1.5 whitespace-nowrap rounded-lg p-1.5 text-xs font-semibold text-text-2 hover:bg-subtle aria-expanded:bg-brand-tint",
                FOCO_SEPARADO
              )}
            >
            <SlidersHorizontal className="h-4 w-4" strokeWidth={1.8} />
              {nFiltros>0&&<span className="size-1.5 rounded-full bg-primary"/>}
            </button>
            {menuFiltros && (
              <div
                role="dialog"
                aria-label="Filtros da caixa de entrada"
                className={cn(styles.popover, "absolute z-30 space-y-3 overflow-auto overscroll-contain rounded-xl border border-border-strong bg-popover p-3 text-popover-foreground shadow-xl")}
              >
                <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
                  <span className="text-sm font-semibold">Filtros de conversas</span>
                  <Button variant="outline" size="icon" className="size-7" aria-label="Fechar filtros" onClick={fecharFiltros}>
                    <X size={14} aria-hidden />
                  </Button>
                </div>
                <label className="block text-xs">Fila
                  <select className="mt-1 w-full rounded-md border bg-background p-2" value={queue?.id??"all"} onChange={e=>{setFilter(e.target.value as typeof filter);if(e.target.value==="groups"){setKind("all");setInbox("all");setStage("all");setOwnership("all");setSoloAnuncios(false);setSoloPorVencer(false)}}}>
                    <option value="all">Abertas</option>{pestanas.slice(3).map(t=><option key={t.id} value={t.id}>{t.label} · {t.count}</option>)}
                  </select></label>
                {!groupsOnly&&<label className="block text-xs">Tipo de interação
                  <select className="mt-1 w-full rounded-md border bg-background p-2" value={kind} onChange={e=>{setKind(e.target.value);if(Object.hasOwn(labels,e.target.value)){setOwnership("all");setStage("all");setSoloPorVencer(false);setSoloAnuncios(false);setSlaFilter("all");if(filter==="postponed")setFilter("all");if(inbox==="email"||inbox==="whatsapp")setInbox("all")}}}>
                  {Object.entries(kinds).filter(([v])=>v==="email"?showEmail:!Object.hasOwn(labels,v)||showCommunity).map(([v,l])=><option key={v} value={v}>{l}{v==="comments"&&unreadComments?" · "+unreadComments+" não "+(unreadComments===1?"lido":"lidos"):""}</option>)}
                  </select></label>}
                {!groupsOnly&&<label className="block text-xs">Canal
                  <select className="mt-1 w-full rounded-md border bg-background p-2" value={inbox} onChange={e=>setInbox(e.target.value)}>
                    <option value="all">Todos os canais</option>{choices.map(c=><option key={c} value={c}>{channelNames[c]??c}</option>)}
                  </select></label>}
                <label className="block text-xs">Responsável
                  <select value={ownership} onChange={e=>setOwnership(e.target.value)} className="mt-1 w-full rounded-md border bg-background p-2">
                    <option value="all">Toda a equipe</option><option value="mine">Minhas</option><option value="none">Sem responsável</option>
                  </select>
                </label>
                <LabelFilter data={tagData} value={tag} onChange={setTag}/>{stages.length > 0 && (
                  <label className="block space-y-1">
                    <span className="kicker text-text-3">Etapa</span>
                    <select
                      value={stage}
                      onChange={(e) => setStage(e.target.value)}
                      aria-label="Filtrar por etapa do funil"
                      className={cn(
                        "w-full rounded-md border border-border-strong bg-background px-2 py-1.5 text-[13px]",
                        FOCO_SEPARADO
                      )}
                    >
                      <option value="all">Todas as etapas</option>
                      {stages.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {/* Como antes: sin ninguna, la casilla no aparece (salvo que esté marcada). */}
                {(venciendo.length > 0 || soloPorVencer) && (
                  <label className="flex cursor-pointer items-center gap-2 text-[13px]">
                    <input
                      type="checkbox"
                      checked={soloPorVencer}
                      onChange={(e) => setSoloPorVencer(e.target.checked)}
                      className="h-4 w-4 accent-[var(--accent)]"
                    />
                    <span className="flex-1">Perto do vencimento</span>
                    <span className="font-mono text-[11px] text-text-3">{venciendo.length}</span>
                  </label>
                )}
                {(deAnuncios.length > 0 || soloAnuncios) && (
                  <label className="flex cursor-pointer items-center gap-2 text-[13px]">
                    <input
                      type="checkbox"
                      checked={soloAnuncios}
                      onChange={(e) => setSoloAnuncios(e.target.checked)}
                      className="h-4 w-4 accent-[var(--accent)]"
                    />
                    <span className="flex-1">De anúncios</span>
                    <span className="font-mono text-[11px] text-text-3">{deAnuncios.length}</span>
                  </label>
                )}
                <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
                  <Button size="sm" variant="outline" disabled={!nFiltros} onClick={limpiarFiltros}>
                    Limpar
                  </Button>
                  <Button size="sm" onClick={fecharFiltros}>Ver conversas</Button>
                </div>
              </div>
            )}
          </div>
          {toggle}
          </div>
        </div>
        <div className={styles.search}>
          <Search className="h-4 w-4 shrink-0 text-text-3" strokeWidth={1.7} />
          <input
            ref={inputRef}
            placeholder={mobile ? (groupsOnly ? "Buscar grupos" : "Buscar conversas") : groupsOnly ? "Buscar grupos ou mensagens…" : onOpenMessage ? "Buscar conversas ou mensagens…" : "Buscar por nome ou telefone…"}
            aria-label="Buscar conversa"
            defaultValue={query}
            onChange={(e) => setQuery(e.target.value)}
            className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-text-3"
          />
          {query && (
            <button
              onClick={clearQuery}
              aria-label="Limpar busca"
              className="shrink-0 rounded-full p-0.5 text-text-3 hover:bg-accent hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          )}
          {!groupsOnly && <label className={styles.channel} data-active={inbox!=="all"} title={channelNames[inbox]??"Todos os canais"}>
          {inbox==="portal"?<Headset size={17}/>:inbox==="email"?<Mail size={17}/>:badge?<ChannelBadge channel={badge} className="size-4"/>:<MessagesSquare size={17} strokeWidth={1.8} aria-hidden/>}<ChevronDown size={13} aria-hidden/>
          <select aria-label="Canais" value={inbox} onChange={e=>setInbox(e.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0">
          <option value="all">Todos os canais</option>
          {choices.map(ch=><option key={ch} value={ch}>{channelNames[ch]??ch} · {inboxCount(ch as Channel)+scopedEmails.filter(r=>accountChannel(r.account)===ch).length}</option>)}
          </select></label>}
        </div>
      </header>

      <div className={styles.filterBar}>
        <div role="tablist" aria-label="Conversas exibidas" className={styles.tabs}>
          {primary.map((tab, index) => (
            <button
              key={tab.id}
              id={tabsId + "-" + tab.id}
              type="button"
              role="tab"
              aria-selected={filter === tab.id}
              aria-controls={tabsId + "-panel"}
              tabIndex={(filter === tab.id || (queue && index===0)) ? 0 : -1}
              onClick={() => setFilter(tab.id)}
              onKeyDown={(event) => navigateTabs(event, index)}
              className={styles.tab}
            >
              <span className={styles.tabLabel}>{tab.label}</span>
              <span
                className={styles.tabCount}
                data-pestana-count={tab.id}
                data-urgent={tab.id === "esperando" && tab.count > 0}
              >
                {tab.count}
              </span>
            </button>
          ))}
        </div>
        {filter === "esperando" && slaAvailable && (
          <div className={styles.slaFilter} data-active={slaFilter !== "all"}>
            <label htmlFor={tabsId + "-sla"}>
              <Clock3 size={15} aria-hidden /> SLA
            </label>
            <select
              id={tabsId + "-sla"}
              value={slaFilter}
              onChange={event => setSlaFilter(event.target.value as typeof slaFilter)}
            >
              <option value="all">Todas em espera</option>
              <option value="overdue">SLA vencido</option>
              <option value="warning">Perto de vencer</option>
              <option value="on-time">No prazo</option>
              <option value="unassigned">Sem responsável</option>
            </select>
            <ChevronDown size={16} aria-hidden />
          </div>
        )}

        {nFiltros > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {tag&&<FiltroPuesto texto={tagData.labels.find(l=>l.id===tag)?.name||"Etiqueta"} onQuitar={()=>setTag("")}/>}{queue&&<FiltroPuesto texto={queue.label} onQuitar={()=>setFilter("all")}/>}
            {kind!=="all"&&<FiltroPuesto texto={kinds[kind]??kind} onQuitar={()=>setKind("all")}/>}
            {inbox!=="all"&&<FiltroPuesto texto={channelNames[inbox]??inbox} onQuitar={()=>setInbox("all")}/>}
            {ownership!=="all" && <FiltroPuesto texto={ownership==="mine"?"Minhas":"Sem responsável"} onQuitar={()=>setOwnership("all")}/>}
            {stage !== "all" && (
              <FiltroPuesto texto={`Etapa: ${stage}`} onQuitar={() => setStage("all")} />
            )}
            {soloPorVencer && (
              <FiltroPuesto texto="Perto do vencimento" onQuitar={() => setSoloPorVencer(false)} />
            )}
            {soloAnuncios && (
              <FiltroPuesto texto="De anúncios" onQuitar={() => setSoloAnuncios(false)} />
            )}
          </div>
        )}
      </div>

      <div id="mobile-waiting-slot" ref={setWaitingSlot} className="shrink-0 md:hidden empty:hidden" />

      <div
        id={tabsId + "-panel"}
        role="tabpanel"
        aria-label={queue?.label} aria-labelledby={queue?undefined:tabsId + "-" + filter}
        tabIndex={0}
        className={styles.tabPanel}
      >
        {/* 079 — Desde 3 letras, los mensajes van en su propia sección, debajo:
            nunca filtran la lista de chats. */}
        {enMensajes && <TituloSeccion>{groupsOnly ? "Grupos" : "Conversas"}</TituloSeccion>}
        {socialNotice&&<p role="status" className="px-3 py-2 text-xs text-text-2">{socialNotice}</p>}
        {loading ? (
          <p className="p-6 text-center text-xs text-text-3">Carregando…</p>
        ) : !groupsOnly && !archivedOnly && allConversations.length === 0 && !emailAccounts.length && !emails.length && !showCommunity ? (
          <InboxEmptyState onSeeded={onSeeded} channels={channels} />
        ) : combined.length === 0 ? (
          <p className="p-6 text-center text-xs text-text-3">
            {/* 028: un canal en el que nadie ha escrito no es una búsqueda fallida. */}
            {groupsOnly ? (query ? "Nenhum grupo encontrado." : "Nenhum grupo por enquanto. Confira se as conversas em grupo estão habilitadas na conexão do WhatsApp Uazapi. Os grupos aparecem ao receber novas mensagens.") : kind==="comments"?"Nenhum comentário encontrado para estes filtros.": inbox !== "all" &&
            !query &&
            filter === "all" &&
            nFiltros === 0 &&
            !conversations.some((c) => c.channel === inbox)
              ? `Ninguém enviou mensagens por ${inbox==="email"?"e-mail":channelNames[inbox]??inbox} ainda.`
              : filter === "esperando"
                ? "Ninguém está aguardando atendimento humano."
                : filter === "postponed" ? "Nenhuma conversa adiada para este filtro."
                : archivedOnly ? "Nenhuma conversa fechada para este filtro." : "Nenhum resultado para este filtro."}
          </p>
        ) : (
          <ul data-lista-chats className={styles.rows}>
            {combined.map((c) => {
              if ("account" in c) {
                const source = interaction(c) === "email" ? "E-mail · " + c.account.name :
                  (c.portal ? portalStates[c.portal.status] : c.social ? labels[c.social.section] : "Direct") +
                  " · " + (channelNames[c.account.platform] ?? c.account.platform);
                return (
                  <li key={c.key}>
                    <button
                      type="button"
                      aria-current={emailSelected === c.key || undefined}
                      onClick={() => onEmail(c)}
                      className={styles.row}
                      data-unread={c.unread || undefined}
                    >
                      <span className={styles.chatAvatar}><ConversationPicture item={c} /></span>
                      <span className={styles.chatContent}>
                        <span className={styles.chatTitle}>
                          <span className={styles.chatName} title={c.name}>{c.name}</span>
                          {c.time && <time dateTime={c.time}>{formatTime(c.time)}</time>}
                        </span>
                        {c.subject && <span className={styles.subject}>{c.subject}</span>}
                        <span className={styles.previewLine}>
                          <span className={styles.chatPreview}>{c.preview}</span>
                          {c.unread && <UnreadBadge count={c.unreadCount} />}
                        </span>
                        <span className={styles.chatMetadata}>
                          <span className={styles.account} title={source}>{source}</span>
                          {waiting(c) && c.time && (
                            <span className={styles.waitTime}>
                              <Clock3 size={12} aria-hidden />
                              {minutosCompactos(Math.max(0, Math.floor((ahora - Date.parse(c.time)) / 60000)))}
                            </span>
                          )}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              }

              const unread = c.unreadCount > 0;
              const active = selectedId === c.id;
              const since = esperaInicio(c);
              const minutos = since && estaEsperando(c, ahora) ? minutosDeEspera(since, ahora) : null;
              const waitLabel = minutos === null ? "" : (c.sla ? slaLabels[slaStatus(c.sla, ahora)] : "Espera") + " · " + textoMinutos(minutos);
              return (
                <li key={c.id} className="group relative">
                  <button
                    onClick={() => onSelect(c.id)}
                    // 055 — Cuál está abierta, para Alt+J/K y los lectores de pantalla.
                    aria-current={active ? "true" : undefined}
                    className={styles.row}
                    data-unread={unread || undefined}
                  >
                    <span className={styles.chatAvatar}>
                      <ConversationPicture item={c} />
                      {c.pinnedAt && <span className={styles.pinMark}><PinMark pinned /></span>}
                    </span>
                    <span className={styles.chatContent}>
                      <span className={styles.chatTitle} data-group={c.group || undefined}>
                        <span className={styles.chatName} title={c.contact.name}>{c.contact.name}</span>
                        {c.group && <span className="rounded-md bg-primary/10 px-1.5 py-0.5 text-xs text-primary">Grupo</span>}
                        {c.lastMessageAt && <time dateTime={c.lastMessageAt}>{formatTime(c.lastMessageAt)}</time>}
                      </span>
                      <span className={styles.previewLine}>
                        <span className={styles.chatPreview}>
                          {(() => {
                            const draft = leerBorrador("responder", c.id);
                            return draft ? (
                              <>
                                <span className="font-semibold text-brand-ink">Rascunho:</span>{" "}
                                {draft.replace(/\s+/g, " ")}
                              </>
                            ) : previewText(c.preview);
                          })()}
                        </span>
                        {(unread || !!tagData.links[c.contact.id]?.length) && (
                        <span className={styles.previewExtras}>
                          <Chips data={tagData} id={c.contact.id} max={1} compact />
                        {unread && <UnreadBadge count={c.unreadCount} />}
                        </span>)}
                      </span>
                      <RecordBadges kind="conversation" id={c.id} records={records}/>
                      <span className={styles.chatMetadata}>
                          {c.stageName && (
                            <StageBadge className={styles.stage} name={c.stageName} color={c.stageColor}
                              fallbackDot={STAGE_DOT[c.stageName] ?? STAGE_DOT_FALLBACK} />
                          )}
                          <span className={styles.account} title={c.accountName || CHANNEL_LABEL[c.channel]}>
                            {c.accountName || CHANNEL_LABEL[c.channel]}
                          </span>
                          {minutos !== null && (
                            <span data-espera={minutos} title={waitLabel} aria-label={waitLabel}
                              className={cn(styles.waitTime, COLOR_NIVEL[c.sla ? nivelDoSla(c.sla, ahora) : nivelDeEspera(minutos)])}>
                              <Clock3 size={12} aria-hidden />
                              {minutosCompactos(minutos)}
                            </span>
                          )}
                      </span>
                      {c.postponedUntil && (
                        <span className={styles.postponed}>
                          <Clock3 size={12} className="shrink-0" aria-hidden />
                          Retomar em {new Date(c.postponedUntil).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
                        </span>
                      )}
                      <span className={styles.chatAlerts}>
                        {!c.composer.uazapi && porVencer(c) && (
                          // 052 — Pasada la ventana, solo con plantilla: se avisa antes.
                          <span
                            data-vence
                            className="inline-flex items-center gap-1 rounded-full border border-warning-soft bg-warning-tint px-2 py-0.5 text-[11px] font-semibold text-warning-text"
                          >
                            <Clock3 className="h-3 w-3" strokeWidth={1.8} />
                            {etiquetaVence(c.windowRemainingMs)}
                          </span>
                        )}
                        <Attendant conversation={c}/>
                        {c.anuncio && (
                          <span
                            className="hidden md:inline-flex min-w-0 items-center gap-1 rounded-full border border-info-soft bg-info-tint px-2 py-0.5 text-[11px] text-info-text"
                            title={titularDeOrigen(c.anuncio.headline, c.anuncio.sourceType)}
                          >
                            <Megaphone className="h-3 w-3 shrink-0" strokeWidth={1.7} />
                            <span className="truncate">
                              {c.anuncio.sourceType==="ad" || c.anuncio.sourceType==="post" ? etiquetaDeOrigen(c.anuncio.sourceType) : "Referência"}
                              {c.anuncio.headline ? ` · ${c.anuncio.headline}` : ""}
                            </span>
                          </span>
                        )}
                      </span>
                    </span>
                  </button>
                  {onTogglePin && (
                    <PinRowButton pinned={Boolean(c.pinnedAt)} onToggle={() => onTogglePin(c)} />
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {!groupsOnly && portalMore && (inbox==="all"||inbox==="portal")&&<button onClick={portalMore} className="w-full p-3 text-xs font-semibold text-brand-text">Carregar mais solicitações do portal</button>}
        {!groupsOnly && emailAccounts.filter(a=>inbox==="all"||accountChannel(a)===inbox).map(a=>{
          const box=emailBoxes[a.accountId];
          if (!box) return <p key={a.accountId} className="px-4 py-2 text-xs">Sincronizando conversas…</p>;
          if (!box.error && !box.next) return null;
          return <div key={a.accountId} className="px-4 py-2 text-xs">{box.error && <p role="alert">{box.error}</p>}
            <button onClick={()=>loadEmail(a,box.error ? undefined : box.next ?? undefined)} className="text-brand-ink">
            {box.error ? "Tentar novamente" : "Carregar conversas anteriores"} · {a.name}</button></div>;
        })}
        {enMensajes && (
          <ResultadosMensajes scope={groupsOnly ? "groups" : "all"} query={query} onOpen={onOpenMessage!} />
        )}
      </div>
    </section>
  );
}

/** 052 (enmienda) — Un filtro puesto desde «Filtrar», con su ✕ para quitarlo. */
function FiltroPuesto({ texto, onQuitar }: { texto: string; onQuitar: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-brand-soft bg-brand-tint py-0.5 pl-2.5 pr-1 text-[12px] font-semibold text-brand-text">
      {texto}
      <button
        type="button"
        onClick={onQuitar}
        aria-label={`Remover filtro ${texto}`}
        className="rounded-full p-0.5 hover:bg-brand-soft"
      >
        <X className="h-3 w-3" strokeWidth={2.2} />
      </button>
    </span>
  );
}
