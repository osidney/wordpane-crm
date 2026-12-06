"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./conversation-list.module.css";
import { useSearchParams } from "next/navigation";
import { Clock3, Hourglass, Inbox, Megaphone, SlidersHorizontal, Search, Sparkles, UserRound, X } from "lucide-react";
import type { ConversationDto } from "@/lib/types";
import { etiquetaDeOrigen, titularDeOrigen } from "@/lib/anuncios";
import { CHANNEL_LABEL, type Channel } from "@/lib/channels";
import { ContactAvatar } from "@/components/avatar";
import { ChannelBadge } from "@/components/channel-badge";
import { matchesQuery } from "@/lib/search";
import { cn } from "@/lib/utils";
import { AvatarChannel } from "./avatar-channel";
import { CustomerAvatar } from "./customer-avatar";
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
  minutosDeEspera,
  nivelDeEspera,
  textoMinutos,
} from "@/lib/esperando";
import { useReloj } from "@/components/esperando/estado";
import { COLOR_NIVEL } from "@/components/esperando/aviso-esperando";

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
import { Mail } from "lucide-react";

export function ConversationList({
  currentMember, emails, emailAccounts, emailSelected, emailBoxes, loadEmail, onEmail,
  conversations: conversationsProp,
  channels,
  selectedId,
  onSelect,
  onSeeded,
  onTogglePin,
  onOpenMessage,
}: {
  currentMember: string;
  emails: InboxEmail[];
  emailAccounts: InboxAccount[];
  emailSelected?: string;
  emailBoxes: Record<string,{next:string|null;error?:string}>;
  loadEmail:(a:InboxAccount,cursor?:string)=>void;
  onEmail:(t:InboxEmail)=>void;
  conversations: ConversationDto[] | null;
  /** Canales encendidos en esta instancia (ADR-001). */
  channels: readonly Channel[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onSeeded: () => void;
  /** 070 — Fijar o desfijar el chat (de cada usuario). */
  onTogglePin?: (conversation: ConversationDto) => void;
  /** 079 — Abrir un mensaje encontrado por el buscador. Sin él, no se busca en mensajes. */
  onOpenMessage?: (r: { conversationId: string; messageId: string }) => void;
}) {
  const [ownership,setOwnership]=useState("all");
  const matchesOwner=(id?:string|null)=>ownership==="all" || (ownership==="mine" ? id===currentMember : !id);
  const [query, setQuery] = useState("");
  // 052 (enmienda) — Dos pestañas y un botón «Filtrar» con lo demás.
  // 077 — Y «Esperando»: los clientes que esperan a una persona.
  const [filter, setFilter] = useState<"all" | "unread" | "esperando" | "postponed" | "archived">("all");
  // Los minutos de espera avanzan solos; no se pide nada al servidor.
  const ahora = useReloj();
  const tabsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tabs = tabsRef.current;
    if (!tabs) return;
    function scrollTabs(event: WheelEvent) {
      if (!tabs || event.ctrlKey || event.deltaX || !event.deltaY) return;
      const end = tabs.scrollWidth - tabs.clientWidth;
      if (end <= 0 || (event.deltaY > 0 ? tabs.scrollLeft >= end - 1 : tabs.scrollLeft <= 0)) return;
      const scroll = event.deltaY * (event.deltaMode === 1 ? 16 : 1);
      event.preventDefault();
      tabs.scrollLeft += scroll;
    }
    tabs.addEventListener("wheel", scrollTabs, { passive: false });
    return () => tabs.removeEventListener("wheel", scrollTabs);
  }, []);
  const [soloPorVencer, setSoloPorVencer] = useState(false);
  const [soloAnuncios, setSoloAnuncios] = useState(false);
  const [menuFiltros, setMenuFiltros] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  // El menú se cierra al hacer clic fuera o con Escape.
  useEffect(() => {
    if (!menuFiltros) return;
    const fuera = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuFiltros(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuFiltros(false);
    };
    document.addEventListener("mousedown", fuera);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", fuera);
      document.removeEventListener("keydown", escape);
    };
  }, [menuFiltros]);
  const [stage, setStage] = useState<string>("all");
  const [connected, setConnected] = useState<{channels: Channel[]; mailboxes: string[]}>({channels: [], mailboxes: []});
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
        if (!controller.signal.aborted) setConnected(data);
      } catch { /* A próxima atualização consulta novamente. */ }
      finally { loading = false; }
    }
    void refresh();
    const timer = setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => { controller.abort(); clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, []);
  const [selectedInbox, setInbox] = useState<Channel | "all" | "email">("all");
  const showEmail = emailAccounts.some(a => connected.mailboxes.includes(a.accountId));
  const inbox = selectedInbox === "email" ? (showEmail ? "email" : "all")
    : selectedInbox !== "all" && connected.channels.includes(selectedInbox) ? selectedInbox : "all";
  const inputRef = useRef<HTMLInputElement>(null);
  // 077 — El cintillo y el aviso abren «Esperando» con `?vista=esperando` o,
  // si la Bandeja ya está abierta, con un evento. Se quitan los filtros: lo
  // que se ve tiene que ser lo mismo que contó el cintillo.
  const vista = useSearchParams().get("vista");
  useEffect(() => {
    const verEsperando = () => {
      setOwnership("all");
      setFilter("esperando");
      setStage("all");
      setSoloPorVencer(false);
      setSoloAnuncios(false);
      setInbox("all");
      if (inputRef.current) inputRef.current.value = "";
      setQuery("");
    };
    if (vista === "esperando") verEsperando();
    window.addEventListener(EVENTO_VER_ESPERANDO, verEsperando);
    return () => window.removeEventListener(EVENTO_VER_ESPERANDO, verEsperando);
  }, [vista]);
  // 055 · D3 — Alt+J / Alt+K recorren la lista en el orden que se ve (con los
  // filtros puestos) y «/» lleva al buscador. Se lee lo visible por ref: el
  // oyente se pone una vez.
  const visibleRef = useRef<string[]>([]);
  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const atajo = atajoBandeja(e);
      if (atajo !== "siguiente" && atajo !== "anterior" && atajo !== "buscar") return;
      if (!sirveEscribiendo(atajo) && esCampoDeTexto(e.target)) return;
      if (hayDialogoAbierto()) return;
      e.preventDefault();
      if (atajo === "buscar") {
        inputRef.current?.focus();
        return;
      }
      const id = vecina(visibleRef.current, selectedRef.current, atajo === "siguiente" ? 1 : -1);
      if (id) onSelectRef.current(id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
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

  const archivedOnly = filter === "archived";
  const loading = conversationsProp === null;
  const allConversations = conversationsProp ?? [];
  const inCurrentTab = (conversation: ConversationDto) => filter === "postponed"
    ? Boolean(conversation.postponedUntil)
    : !conversation.postponedUntil && Boolean(conversation.archived) === archivedOnly;
  const conversations = allConversations.filter(inCurrentTab);
  const scopedEmails = filter === "postponed" ? [] : emails.filter((email) => Boolean(email.archived) === archivedOnly);

  // Solo NOMBRE y TELÉFONO, como cualquier filtro de contactos. Antes también
  // miraba el preview, y como el agente nombra al dueño en sus propios
  // mensajes, buscar ese nombre devolvía media bandeja. Encima era una
  // búsqueda de mensajes a medias: solo el último de cada hilo, no el historial.
  const searched = allConversations.filter(
    (c) =>
      matchesQuery(query, {
        text: [c.contact.name],
        phone: c.contact.phone,
      }) && (stage === "all" || c.stageName === stage)
  );
  // La bandeja elegida es el filtro de AFUERA: "Todas" y "No leídas" cuentan
  // dentro de ella, no sobre la suma de los dos canales.
  const inInbox =
    inbox === "all" ? searched : searched.filter((c) => c.channel === inbox);
  const inboxCount = (ch: Channel) =>
    searched.filter((c) => c.channel === ch && inCurrentTab(c)).length;
  // 018: las que abrió un anuncio (o una publicación con botón de WhatsApp).
  const deAnuncios = inInbox.filter((c) => c.anuncio !== null);
  // 052 — A la ventana le quedan 2 h o menos.
  const venciendo = inInbox.filter(porVencer);
  // Lo del menú «Filtrar» se aplica antes de las pestañas: «Todas» y «No
  // leídas» cuentan dentro de lo filtrado.
  const filtrado = inInbox.filter(
    (c) => matchesOwner(c.assigneeId) && (!soloPorVencer || porVencer(c)) && (!soloAnuncios || c.anuncio !== null)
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
    .sort((a, b) => Date.parse(a.espera!.desde) - Date.parse(b.espera!.desde));
  const visible = archivedOnly ? fijadosPrimero(archived) :
    filter === "postponed" ? postponed :
    filter === "esperando"
      ? esperando
      : fijadosPrimero(filter === "unread" ? active.filter((c) => c.unreadCount > 0) : active);
  const mailRows = (inbox==="all" || inbox==="email") && stage==="all" && !soloPorVencer && !soloAnuncios
    ? emails.filter(t=>matchesOwner(t.assigneeId) && matchesQuery(query,{text:[t.name,t.subject ?? "",t.account.name],phone:null})) : [];
  const activeMail = mailRows.filter(t=>!t.archived);
  const archivedMail = mailRows.filter(t=>t.archived);
  const shownMail = archivedOnly ? archivedMail : activeMail.filter(t=>filter==="all" || (filter==="unread" && t.unread));
  const combined: (InboxEmail | ConversationDto)[] = [...visible,...shownMail];
  if(shownMail.length) combined.sort((a,b)=>{
    const pin=(x:InboxEmail|ConversationDto)=>"pinnedAt" in x && x.pinnedAt ? 1 : 0;
    const time=(x:InboxEmail|ConversationDto)=>Date.parse(("account" in x ? x.time : x.lastMessageAt) ?? "") || 0;
    return pin(b)-pin(a) || time(b)-time(a);
  });
  visibleRef.current = visible.map((c) => c.id);
  const pestanas: { id: typeof filter; label: string; count: number }[] = [
    { id: "all", label: "Todas", count: active.length + activeMail.length },
    { id: "unread", label: "Não lidas", count: unreadCount + activeMail.filter(t=>t.unread).length },
    { id: "esperando", label: "Aguardando", count: esperando.length },
    { id: "postponed", label: "Adiadas", count: postponed.length },
    { id: "archived", label: "Fechado", count: archived.length + archivedMail.length },
  ];
  const nFiltros = Number(ownership!=="all") + (stage !== "all" ? 1 : 0) + (soloPorVencer ? 1 : 0) + (soloAnuncios ? 1 : 0);
  function limpiarFiltros() {
    setOwnership("all");
    setStage("all");
    setSoloPorVencer(false);
    setSoloAnuncios(false);
  }
  // Con un solo canal encendido no hay bandejas que distinguir: ni marca en
  // los renglones ni filtro. La pantalla queda exactamente como antes de 014.
  const enMensajes = onOpenMessage !== undefined && buscaEnMensajes(query);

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

  return (
    <section aria-labelledby="inbox-list-title" className="flex h-full min-h-0 flex-col bg-background lg:tarjeta lg:overflow-hidden">
      <header className={styles.header}>
        <div className="flex items-center gap-2">
          <span aria-hidden className={styles.headingIcon}><Inbox size={18} strokeWidth={1.8} /></span>
          <h2 id="inbox-list-title" className="min-w-0 text-base font-semibold leading-tight tracking-tight sm:text-lg">Caixa de entrada</h2>
          <span className={styles.total}>{conversations.length+scopedEmails.length}</span>
          <div ref={menuRef} className="relative ml-auto shrink-0">
            <button
              type="button"
              onClick={() => setMenuFiltros((v) => !v)}
              aria-expanded={menuFiltros}
              aria-haspopup="dialog"
              aria-label={nFiltros > 0 ? `Filtrar · ${nFiltros}` : "Filtrar"}
              title="Filtrar"
              className={cn(
                "flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1.5 text-[12.5px] font-semibold transition-colors",
                FOCO_SEPARADO,
                nFiltros > 0 ? "text-brand-ink" : "text-text-2 hover:bg-subtle hover:text-foreground"
              )}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.9} />
              {nFiltros > 0 && `· ${nFiltros}`}
            </button>
            {menuFiltros && (
              <div
                role="dialog"
                aria-label="Filtros da caixa de entrada"
                className="absolute right-0 top-full z-30 mt-1 max-h-[calc(100dvh-7rem)] w-[min(280px,calc(100vw-2rem))] space-y-3 overflow-auto overscroll-contain rounded-xl border border-border-strong bg-popover p-3 text-popover-foreground shadow-xl"
              >
                <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
                  <span className="text-sm font-semibold">Filtros</span>
                  <Button variant="outline" size="icon" className="size-7" aria-label="Fechar filtros" onClick={() => {
                    setMenuFiltros(false);
                    menuRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
                  }}>
                    <X size={14} aria-hidden />
                  </Button>
                </div>
                <label className="block text-xs">Responsável
                  <select value={ownership} onChange={e=>setOwnership(e.target.value)} className="mt-1 w-full rounded-md border bg-background p-2">
                    <option value="all">Toda a equipe</option><option value="mine">Minhas</option><option value="none">Sem responsável</option>
                  </select>
                </label>
                {stages.length > 0 && (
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
                {nFiltros > 0 && (
                  <button
                    type="button"
                    onClick={limpiarFiltros}
                    className="block w-full text-right text-[12.5px] font-semibold text-brand-ink hover:underline"
                  >
                    Limpar filtros
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
          {(connected.channels.length > 0 || showEmail) && (
            <div aria-label="Canais" role="group" className={styles.channels}>
              {showEmail && <button title="Ver somente e-mails" aria-pressed={inbox==="email"} className={styles.channel} aria-label={`E-mails · ${scopedEmails.length}`} onClick={()=>setInbox(inbox==="email"?"all":"email")}><Mail size={14}/> {scopedEmails.length}</button>}
              {connected.channels.map((ch) => {
                const on = inbox === ch;
                return (
                  <button
                    key={ch}
                    onClick={() => setInbox(on ? "all" : ch)}
                    aria-pressed={on}
                    title={
                      on
                        ? "Ver todas as caixas de entrada"
                        : `Ver somente ${CHANNEL_LABEL[ch]}`
                    }
                    aria-label={`${CHANNEL_LABEL[ch]} · ${inboxCount(ch)}`}
                    className={styles.channel}
                  >
                    <ChannelBadge
                      channel={ch}
                      className="h-[13px] w-[13px] rounded-[4px]"
                    />
                    {inboxCount(ch)}
                  </button>
                );
              })}
            </div>
          )}
        <div className={styles.search}>
          <Search className="h-4 w-4 shrink-0 text-text-3" strokeWidth={1.7} />
          <input
            ref={inputRef}
            placeholder={onOpenMessage ? "Buscar conversas ou mensagens…" : "Buscar por nome ou telefone…"}
            aria-label="Buscar conversa"
            defaultValue=""
            onChange={(e) => setQuery(e.target.value)}
            className="w-full bg-transparent text-[13px] outline-none placeholder:text-text-3"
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
        </div>
      </header>

      {/* 052 (enmienda) — «Todas | No leídas» y un solo botón «Filtrar»: la
          etapa, «Por vencer» y «De anuncios» viven en su menú, y lo elegido
          se ve abajo como etiquetas que se quitan con ✕. */}
      <div className="border-b px-2 pb-2 sm:px-3">
        {/* 077 — Con «Esperando» son tres pestañas: más juntas, y «Filtrar»
            queda en su icono para que quepa en el celular. */}
        <div className="flex items-center gap-2">
          <div ref={tabsRef} role="tablist" aria-label="Conversas exibidas" className={styles.tabs}>
            {pestanas.map((f) => (
              <button
                key={f.id}
                role="tab"
                aria-selected={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={styles.tab}
              >
                {f.label}
                <span
                  data-pestana-count={f.id}
                  className={cn(
                    "font-mono text-[11px] font-medium",
                    f.id === "esperando" && f.count > 0 ? "font-bold text-danger-text" : "text-text-3"
                  )}
                >
                  {f.count}
                </span>
              </button>
            ))}
          </div>


        </div>

        {nFiltros > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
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

      <div className="flex-1 overflow-y-auto">
        {/* 079 — Desde 3 letras, los mensajes van en su propia sección, debajo:
            nunca filtran la lista de chats. */}
        {enMensajes && <TituloSeccion>Conversas</TituloSeccion>}
        {loading ? (
          <p className="p-6 text-center text-xs text-text-3">Carregando…</p>
        ) : !archivedOnly && allConversations.length === 0 && !emailAccounts.length ? (
          <InboxEmptyState onSeeded={onSeeded} channels={channels} />
        ) : combined.length === 0 ? (
          <p className="p-6 text-center text-xs text-text-3">
            {/* 028: un canal en el que nadie ha escrito no es una búsqueda fallida. */}
            {inbox !== "all" &&
            !query &&
            filter === "all" &&
            nFiltros === 0 &&
            !conversations.some((c) => c.channel === inbox)
              ? `Ninguém enviou mensagens por ${inbox==="email"?"e-mail":CHANNEL_LABEL[inbox]} ainda.`
              : filter === "esperando"
                ? "Ninguém está aguardando atendimento humano."
                : filter === "postponed" ? "Nenhuma conversa adiada para este filtro."
                : archivedOnly ? "Nenhuma conversa fechada para este filtro." : "Nenhum resultado para este filtro."}
          </p>
        ) : (
          <ul data-lista-chats className={styles.rows}>
            {combined.map((c) => {
              if ("account" in c) return <li key={c.key}><button
                aria-current={emailSelected===c.key || undefined} onClick={()=>onEmail(c)}
                className={styles.row}>
                <AvatarChannel channel="email">
                  <ContactAvatar name={c.name} seed={c.key} size="lg" src={c.picture} />
                </AvatarChannel><span className="min-w-0 flex-1">
                <span className="flex justify-between gap-2"><span className={cn("truncate text-sm",c.unread && "font-semibold")}>{c.name}</span>
                {c.time && <time className="shrink-0 text-xs text-text-3">{formatTime(c.time)}</time>}</span>
                <span className="block truncate text-xs text-text-3">E-mail · {c.account.name}</span>
                <span className="block truncate text-sm">{c.subject}</span><span className="block truncate text-xs text-text-2">{c.preview}</span></span>
              </button></li>;

              const unread = c.unreadCount > 0;
              const active = selectedId === c.id;
              const minutos = estaEsperando(c, ahora) ? minutosDeEspera(c.espera!.desde, ahora) : null;
              return (
                <li key={c.id} className="group relative">
                  <button
                    onClick={() => onSelect(c.id)}
                    // 055 — Cuál está abierta, para Alt+J/K y los lectores de pantalla.
                    aria-current={active ? "true" : undefined}
                    className={styles.row}
                  >
                    <AvatarChannel channel={c.channel} windowOpen={c.windowOpen}>
                      <CustomerAvatar name={c.contact.name} channel={c.channel} seed={c.contact.id} size="lg" />
                    </AvatarChannel>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span
                            className={cn(
                              "truncate text-sm",
                              unread ? "font-semibold" : "font-medium"
                            )}
                          >
                            {c.contact.name}
                          </span>
                        </span>
                        <span
                          className={cn(
                            "flex shrink-0 items-center gap-1 font-mono text-[10.5px] tracking-[0.02em]",
                            unread ? "font-semibold text-brand-ink" : "text-text-3"
                          )}
                        >
                          <PinMark pinned={Boolean(c.pinnedAt)} />
                          {formatTime(c.lastMessageAt)}
                        </span>
                      </span>
                      {c.accountName && <span className="block truncate text-xs text-text-3">{c.accountName}</span>}
                      {c.postponedUntil && (
                        <span className="flex items-center gap-1 text-xs text-text-3">
                          <Clock3 size={12} aria-hidden />
                          Retomar em {new Date(c.postponedUntil).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
                        </span>
                      )}
                      <span className="mt-0.5 flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            "truncate text-[13px]",
                            unread ? "font-medium text-text-2" : "text-text-3"
                          )}
                        >
                          {(() => {
                            // 051 — Como WhatsApp: lo que quedó a medias se ve.
                            const borrador = leerBorrador("responder", c.id);
                            return borrador ? (
                              <>
                                <span className="font-semibold text-brand-ink">Rascunho:</span>{" "}
                                {borrador.replace(/\s+/g, " ")}
                              </>
                            ) : (
                              previewText(c.preview)
                            );
                          })()}
                        </span>
                        {unread && (
                          <span className="flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-brand px-1.5 text-[10.5px] font-semibold text-brand-fg">
                            {c.unreadCount}
                          </span>
                        )}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-1">
                        {c.stageName && (
                          <span title={c.stageName} className="inline-flex max-w-[55%] items-center gap-1 rounded-full border border-border-strong bg-chip px-1.5 py-px text-[10.5px] font-medium leading-4 text-text-2">
                            <span
                              className="h-1.5 w-1.5 shrink-0 rounded-full"
                              style={{
                                background: STAGE_DOT[c.stageName] ?? STAGE_DOT_FALLBACK,
                              }}
                            />
                            <span className="truncate">{c.stageName}</span>
                          </span>
                        )}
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
                        {minutos !== null ? (
                          // 077 — Espera a una persona: cuánto lleva, con color.
                          <span
                            data-espera={minutos}
                            title="Aguarda atendimento desde a primeira mensagem sem resposta"
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                              COLOR_NIVEL[nivelDeEspera(minutos)]
                            )}
                          >
                            <Hourglass className="h-3 w-3" strokeWidth={1.8} />
                            Espera · {textoMinutos(minutos)}
                          </span>
                        ) : (
                          c.handoffAt && (
                            <span aria-label="Atendimento humano" title="Atendimento humano" className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-warning-soft bg-warning-tint px-1.5 py-px text-[10.5px] leading-4 text-warning-text">
                              <UserRound className="h-3 w-3" strokeWidth={1.7} />
                              Humano
                            </span>
                          )
                        )}
                        {c.anuncio && (
                          <span
                            className="inline-flex min-w-0 items-center gap-1 rounded-full border border-info-soft bg-info-tint px-2 py-0.5 text-[11px] text-info-text"
                            title={titularDeOrigen(c.anuncio.headline, c.anuncio.sourceType)}
                          >
                            <Megaphone className="h-3 w-3 shrink-0" strokeWidth={1.7} />
                            <span className="truncate">
                              {etiquetaDeOrigen(c.anuncio.sourceType)}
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
        {(inbox==="all" || inbox==="email") && emailAccounts.map(a=>{
          const box=emailBoxes[a.accountId];
          if (!box) return <p key={a.accountId} className="px-4 py-2 text-xs">Sincronizando e-mails…</p>;
          if (!box.error && !box.next) return null;
          return <div key={a.accountId} className="px-4 py-2 text-xs">{box.error && <p role="alert">{box.error}</p>}
            <button onClick={()=>loadEmail(a,box.error ? undefined : box.next ?? undefined)} className="text-brand-ink">
            {box.error ? "Tentar novamente" : "Carregar e-mails anteriores"} · {a.name}</button></div>;
        })}
        {enMensajes && (
          <ResultadosMensajes query={query} onOpen={onOpenMessage!} />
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
