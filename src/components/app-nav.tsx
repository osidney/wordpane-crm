"use client";
import {changedId,inboxRefresh,mergeRows} from "@/lib/inbox-refresh";

import { workspaceMenu } from "@/lib/workspace-menu";
import { FindButton, ModuleList, ModuleSearch } from "./workspace-menu";
import side from "./workspace-menu.module.css";
import { CircleHelp, MessageCircleQuestion } from "lucide-react";
import { createPortal } from "react-dom";
import { syncPwaBadge } from "@/lib/pwa-badge";
import { PwaBottomNav } from "./pwa-bottom-nav";
import { CrmHelp } from "@/components/help/crm-help";
import { needsConversationFilter, canUseModule, hasPermission, pageModule, type CrmAccess } from "@/lib/auth/crm-access";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useContext } from "react";
import { InboxWorkspace } from "./inbox/inbox-view";
import { Volume2, VolumeX, AlertTriangle, UserRound, LogOut, X } from "lucide-react";
import { PhotoOverlay } from "@/components/avatar";
import { MenuOrganizer } from "./menu-organizer";
import { ChevronRight, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { BrandTile } from "@/components/brand-mark";
import { BotonInstalar } from "@/components/pwa";
import { BotonActivarAvisos } from "@/components/activar-avisos";
import { limpiarBorradores } from "@/lib/borradores";
import {
  alDesmontarBandeja,
  alPublicarLista,
  bandejaMontada,
  esperarLista,

  type ConversacionDeLista,
} from "@/lib/lista-compartida";
import type { Branding } from "@/lib/branding";
import type { Apariencia } from "@/lib/temas";
import { cn, initials } from "@/lib/utils";
import type { VerticalId } from "@/lib/verticals";
import { appNavGroups, isNavActive, orderNavGroups, SETTINGS_ITEM, type NavItem } from "@/lib/nav";
import { signOut } from "@/lib/auth/client";
import { useEvents } from "@/components/use-events";
import {
  debeSonar,
  guardarSonido,
  abrirConversacionDeAviso,
  mostrarAvisoSistema,
  permisoAvisos,
  preferenciasPermitemSom,
  useSonidoActivado,
  reproducirAviso,
  sonidoActivado,
  useDesbloquearAudio,
  useTituloNoLeidos,
} from "@/components/avisos-de-mensajes";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  cuerpoAviso,
  debeAvisarSistema,
  urlDeAvisoSegura,
  urlDeConversacion,
} from "@/lib/avisos-sistema";
import { appIconHref } from "@/lib/pwa";
import { BrandLogo } from "@/components/brand-mark";
import {
  BUILD_COMMIT,
  UNVERIFIED_COMMIT_NOTE,
  versionLabel,
  versionTitle,
  type ResolvedCommit,
} from "@/lib/version";
import { RESPALDO_MS } from "@/lib/esperando";
import { publicarParaEsperando } from "@/components/esperando/estado";

/**
 * Un renglón del menú, como el `side-item` del mockup de la landing: texto
 * semibold, esquinas de 9px y, activo, lavado del acento con tinta azul.
 * Exportado para la vista previa de Configuración → Marca, que pinta la barra.
 */
export function navItemClass(active: boolean) {
  return cn(
    "flex items-center gap-[10px] rounded-lg px-2.5 py-2.5 text-[13.5px] font-semibold transition-colors lg:py-2",
    // Acento sólido: dentro de `.nav-dark` es el calculado para fondo oscuro,
    // así que contrasta con la barra (≥ 3.5:1) sea cual sea el white-label.
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
    active
      ? "bg-brand text-brand-fg"
      : "text-text-2 hover:bg-accent hover:text-foreground"
  );
}

export function AppNav({
  branding,
  userKey,
  userName,
  userPhoto,
  role,
  access,
  apariencia,
  commit,
  manualMenu,
  menuFavorites,
  menuOrder = [],
  academy=false, marketing=false, commerce=false, inter=false, fiscal=false, proposals=false,
  tasks=false,
  followup=false,
  instagramAutomations=false,
  prospecting=false,
  gym=false,
  verticals=[],
  mailbox=false,
  forms=false, campaigns=false, emailMarketing=false,
  recurring = false,
  agenda = false,
  open = false,
  shortcutSlot,
  onOpen,
  onClose,
}: {
  branding: Branding;
  userKey: string;
  userName: string;
  userPhoto?: string;
  role: string;
  access?: CrmAccess;
  apariencia: Apariencia;
  /**
   * Commit resuelto en el servidor. Gana al de build porque puede venir de la
   * plataforma cuando quien construyó no lo pasó como build-arg — y en ese
   * caso llega con `verified: false`, y la insignia lo dice.
   */
  commit?: ResolvedCommit;
  /**
   * 015 — ¿hay agenda en esta instancia? Viene del servidor por prop y no se
   * deduce de los datos: una instancia con la agenda encendida pero sin citas
   * todavía debe ver la entrada igual.
   */
  manualMenu?: boolean;
  menuFavorites?: string[];
  menuOrder?: string[];
  academy?:boolean; marketing?:boolean; commerce?:boolean; inter?:boolean; fiscal?:boolean; proposals?:boolean;
  tasks?:boolean;
  followup?:boolean;
  instagramAutomations?:boolean;
  prospecting?:boolean;
  gym?:boolean;
  verticals?:VerticalId[];
  mailbox?:boolean;
  forms?:boolean; campaigns?:boolean; emailMarketing?:boolean;
  recurring?: boolean;
  agenda?: boolean;
  /** Solo aplica por debajo de `lg`: en escritorio el lateral es fijo. */
  open?: boolean;
  shortcutSlot?: HTMLDivElement | null;
  onOpen?: () => void;
  onClose?: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [loadedUnread, setUnread] = useState<number>();
  const unread = loadedUnread ?? 0;
  const signedOut = useRef(false);
  useEffect(() => {
    if (!signedOut.current && loadedUnread !== undefined) void syncPwaBadge(loadedUnread);
  }, [loadedUnread]);
  // 045 — Chats con algo sin leer: es lo que WhatsApp cuenta en la pestaña.
  const [chats, setChats] = useState(0);
  const sonido = useSonidoActivado();

  const latest=useRef<ConversacionDeLista[]|null>(null);
  const contar = useCallback((lista: ConversacionDeLista[]) => {
    latest.current=lista;
    const abertas = lista.filter(c => c.group || !c.archived);
    setUnread(abertas.reduce((a, c) => a + c.unreadCount, 0));
    setChats(abertas.filter((c) => c.unreadCount > 0).length);
    // 077 — El cintillo y el aviso de «Esperando» cuentan sobre esta misma
    // lista: la de la Bandeja si está abierta, o la que pide el menú.
    publicarParaEsperando(abertas);
  }, []);

  const pedirLista=useMemo(()=>inboxRefresh(async requested=>{
    if(bandejaMontada())return null;
    const ids=latest.current ? requested : undefined;
    const res=await fetch("/api/conversations"+(ids?"?ids="+ids.join(","):""),{signal:AbortSignal.timeout(20000)}).catch(()=>null);
    if(!res?.ok || bandejaMontada())return null;
    const data=await res.json() as {conversations:ConversacionDeLista[]};
    const next=ids && latest.current ? mergeRows(latest.current,ids,data.conversations) : data.conversations;
    if(!bandejaMontada())contar(next);
    return next;
  }),[contar]);
  const refetchUnread = useCallback(
    (id?:string) => (bandejaMontada() ? Promise.resolve(null) : pedirLista(id)),
    [pedirLista]
  );

  useEffect(() => alPublicarLista(contar), [contar]);
  // Al salir de la Bandeja, el contador vuelve a depender del menú.
  useEffect(() => alDesmontarBandeja(() => void pedirLista()), [pedirLista]);
  useEffect(() => {
    if (!bandejaMontada()) void pedirLista();
  }, [pedirLista]);

  // 077 — Respaldo de baja frecuencia, por si se perdió un evento del tiempo
  // real fuera de la Bandeja (ella relee la suya al reconectar). Solo con la
  // página al frente: una pestaña olvidada no consulta nada.
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void refetchUnread();
    }, RESPALDO_MS);
    return () => clearInterval(t);
  }, [refetchUnread]);

  useDesbloquearAudio();
  useTituloNoLeidos(chats);

  // 056 — Tocar un aviso del sistema (vía el service worker) abre su chat.
  useEffect(() => {
    const sw = navigator.serviceWorker;
    if (!sw) return;
    const alMensaje = (e: MessageEvent) => {
      const datos = e.data as { tipo?: string; url?: unknown } | null;
      const url = datos?.tipo === "abrir" ? urlDeAvisoSegura(datos.url) : null;
      if (url) e.ports?.[0]?.postMessage("ok");
      if (url) abrirConversacionDeAviso(url, (u) => router.push(u));
    };
    sw.addEventListener("message", alMensaje);
    return () => sw.removeEventListener("message", alMensaje);
  }, [router]);

  const refreshReminders = () => window.dispatchEvent(new Event("action-reminders-changed"));
  useEvents({
    onLeadCreated: refreshReminders,
    onPipelineUpdated: refreshReminders,
    onMessageNew: async ({ conversationId, message, group }) => {
      const m = message as Parameters<typeof cuerpoAviso>[0] & { direction?: string };
      const mensagem = { direction: m.direction, conversationId, group };
      const silencioso = !preferenciasPermitemSom(mensagem);
      if (debeSonar(mensagem)) reproducirAviso();
      // 056 · D2 — Se decide ANTES de releer la lista: lo que cuenta es si el
      // operador miraba cuando llegó.
      const avisar = debeAvisarSistema({
        direction: m.direction,
        campana: sonidoActivado(),
        permiso: permisoAvisos(),
        visible: document.visibilityState === "visible",
        foco: document.hasFocus(),
      });
      // Con la Bandeja abierta, el nombre llega en la lista que ella publica.
      const lista = bandejaMontada()
        ? await esperarLista(8000, (l) => !avisar || l.some((c) => c.id === conversationId))
        : await refetchUnread(conversationId);
      // El nombre sale de la Bandeja: una conversación del Laboratorio no está
      // en la lista y no avisa.
      const conv = avisar ? lista?.find((c) => c.id === conversationId) : undefined;
      if (conv) {
        void mostrarAvisoSistema({
          titulo: conv.contact.name,
          cuerpo: cuerpoAviso(m),
          tag: conversationId,
          url: urlDeConversacion(conversationId),
          icono: appIconHref(branding, 192),
          silencioso,
          alAbrir: (url) => abrirConversacionDeAviso(url, (u) => router.push(u)),
        });
      }
    },
    onConversationUpdated: ({conversation}) => void refetchUnread(changedId(conversation)),
    onAssignmentChanged: () => void refetchUnread(),
    // 077: tras un corte, lo que pasó mientras tanto (alguien contestó, otro
    // cliente escribió) cambia quién espera.
    onReconnect: () => void refetchUnread(),
  });

  const version = commit ?? { commit: BUILD_COMMIT, verified: BUILD_COMMIT !== "" };
  // #87 — Qué hay en el menú y en qué grupo lo decide `appNavGroups`; aquí
  // solo se pinta.
  const [editingMenu,setEditingMenu] = useState(false);
  const user = { role, access };
  const defaults = appNavGroups({ intelligence: role==="owner", ...Object.fromEntries(verticals.map(id => [id, true])), mailbox, agenda, role, recurring, forms, campaigns, emailMarketing, gym, prospecting, tasks, followup, instagramAutomations, academy, marketing, commerce, inter, fiscal, proposals, delegated: !!access?.policy })
    .map(group => ({ ...group, items: group.items.filter(item => {
      const section = pageModule(item.href);
      return !section || !access?.policy && !access?.confidential && !access?.connectionLimited || canUseModule(user, section);
    }) })).filter(group => group.items.length > 0);
  const settingsItem = !access?.policy || canUseModule(user, "settings")
    ? SETTINGS_ITEM
    : hasPermission(user, "managePermissions")
      ? { ...SETTINGS_ITEM, href: "/settings/team/permissions", label: "Permissões da equipe" }
      : undefined;

  const items = defaults.flatMap(group => group.items);
  const showSettings = canUseModule(user, "settings") && !needsConversationFilter(user);
  const helpItems = items.filter(item => item.href !== "/onboarding" || showSettings);
  if (instagramAutomations && canUseModule(user, "inbox") && !helpItems.some(i=>i.href==="/automacoes-instagram")) helpItems.push({href:"/automacoes-instagram",label:"Automações do Instagram",icon:MessageCircleQuestion});
  if (showSettings && settingsItem?.href === "/settings") helpItems.push(settingsItem);
  const groups = orderNavGroups(defaults, menuOrder);
  const menu = workspaceMenu(groups,menuFavorites,!!manualMenu);
  const [searching,find] = useState(false);
  useEffect(()=>{
    const shortcut=(event:KeyboardEvent)=>{
      if(!(event.ctrlKey||event.metaKey)||event.key.toLowerCase()!=="k"||event.defaultPrevented||
        document.querySelector("dialog[open]")||(event.target instanceof HTMLElement&&event.target.closest("input,textarea,select,[contenteditable=true]"))) return;
      event.preventDefault();
      find(true);
    };
    window.addEventListener("keydown",shortcut);
    return ()=>window.removeEventListener("keydown",shortcut);
  },[]);
  function renderItem(item: NavItem) {
    const active = isNavActive(pathname, item.href);
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={onClose}
        className="wp-nav-link"
        aria-current={active ? "page" : undefined}
      >
        <item.icon
          className="h-5 w-5 shrink-0"
          strokeWidth={1.8}
          aria-hidden
        />
        <span className="flex-1">{item.label}</span>
        {item.badge && unread > 0 && (
          <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brand px-1.5 text-[10.5px] font-bold text-brand-fg">
            {unread}
          </span>
        )}
      </Link>
    );
  }

  const salir = async () => {
    // 051 — Los borradores no se quedan en una computadora compartida.
    limpiarBorradores();
    await signOut();
    signedOut.current = true;
    void syncPwaBadge(0, true);
    router.push("/login");
    router.refresh();
  };
  const campana = (expanded: boolean) => (
    <button
      type="button"
      onClick={() => guardarSonido(!sonido)}
      aria-label={sonido ? "Som das mensagens ativado" : "Som das mensagens silenciado"}
      aria-pressed={sonido}
      title={sonido ? "Silenciar som de novas mensagens" : "Ativar som de novas mensagens"}
      className={expanded ? "wp-nav-link text-left" : "rounded p-1 text-[var(--wp-side-icon)] transition-colors hover:text-[var(--wp-side-text)]"}
    >
      {sonido ? <Volume2 size={expanded ? 18 : 16} strokeWidth={1.7} /> : <VolumeX size={expanded ? 18 : 16} strokeWidth={1.7} />}
      {expanded && <>
        Som do chat
        <span aria-hidden className={cn("ml-auto flex h-4 w-7 shrink-0 items-center rounded-full p-0.5", sonido ? "bg-emerald-500" : "bg-white/25")}>
          <span className={cn("size-3 rounded-full bg-white transition-transform", sonido && "translate-x-3")} />
        </span>
      </>}
    </button>
  );
  const versionTitulo = versionTitle(branding.name, version);
  const versionTexto = (
    <>
      {versionLabel(version.commit)}
      {version.commit && !version.verified && (
        <span className="mt-0.5 flex items-center gap-1">
          <AlertTriangle className="h-3 w-3 shrink-0 text-warning-text" strokeWidth={2} aria-hidden />
          {UNVERIFIED_COMMIT_NOTE}
        </span>
      )}
    </>
  );

  return (
    <>
    {shortcutSlot && onOpen && !open && createPortal(
      <PwaBottomNav groups={groups} pathname={pathname} unread={unread} onOpen={onOpen} />,
      shortcutSlot,
    )}
    <CrmHelp items={helpItems} userKey={userKey} aiEnabled={canUseModule(user, "agent", true)} />
    {editingMenu && <MenuOrganizer menu={menu} defaults={defaults} onClose={()=>setEditingMenu(false)} />}
    {searching && <ModuleSearch layout={menu.layout} items={groups.flatMap(group=>group.items)} selected={menu.selected}
      onClose={()=>find(false)} navigate={()=>{find(false);onClose?.()}}
      organize={()=>{find(false);setEditingMenu(true)}} />}
    <Riel
      menu={menu}
      find={()=>find(true)}
      branding={branding}
      pathname={pathname}
      unread={unread}
      userName={userName} userPhoto={userPhoto}
      role={role}
      settingsItem={settingsItem}
      apariencia={apariencia}
      campana={campana}
      version={versionTexto}
      versionTitulo={versionTitulo}
      onSalir={() => void salir()}
    />
    <aside
      className={cn(
        side.mobile,
        "fixed inset-y-0 left-0 z-50 flex w-[min(18rem,calc(100vw-1.5rem))] shrink-0 flex-col overflow-hidden rounded-r-[var(--radio-tarjeta)] border-r p-3 transition-[transform,visibility] duration-200 lg:hidden",
        open ? "visible translate-x-0 shadow-pop" : "invisible -translate-x-full"
      )}
    >
      {/* Marca: el logo de WordPane CRM o, white-label, la inicial y el nombre */}
      <div className="mb-3 flex shrink-0 items-center justify-between gap-3 px-2.5 py-1">
        <Link href="/meu-dia" aria-label={`${branding.name} · Meu dia`} onClick={onClose} className="inline-flex min-w-0 rounded-md">
          <BrandLogo branding={branding} />
        </Link>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar menu"
          className="grid size-9 shrink-0 place-items-center rounded-full border bg-card text-text-2 hover:bg-accent hover:text-foreground"
        >
          <X size={17} strokeWidth={1.8} aria-hidden />
        </button>
      </div>

      <FindButton open={()=>find(true)}/>
      <nav className="wp-nav-scroll overscroll-contain" aria-label="Seções">
        <ModuleList menu={menu} render={renderItem} pathname={pathname} unread={unread}/>
        <hr className="my-2 border-[var(--wp-side-line)]"/>
        {role==="owner" && <button type="button" className="wp-nav-link" onClick={()=>{onClose?.();window.dispatchEvent(new Event("wp:intelligence"))}}>
          <MessageCircleQuestion size={19} aria-hidden/>Perguntar ao CRM
        </button>}
        <button type="button" className="wp-nav-link" onClick={() => {
          onClose?.();
          window.dispatchEvent(new Event("wp:help"));
        }}><CircleHelp size={19} aria-hidden />Central de ajuda</button>
        {settingsItem && renderItem(settingsItem)}
      </nav>
      <footer className="relative mt-2 flex shrink-0 items-center gap-2 border-t pt-2 pb-[env(safe-area-inset-bottom)]">
        {open && <AccountMenu mobile userName={userName} userPhoto={userPhoto} role={role}
          apariencia={apariencia} onSalir={() => void salir()}
          version={versionTexto} versionTitulo={versionTitulo} onNavigate={onClose} />}
        <span className="shrink-0 [&>button]:grid [&>button]:size-11 [&>button]:place-items-center [&>button]:rounded-xl [&>button]:border">
          {campana(false)}
        </span>
      </footer>
    </aside>
    </>
  );
}

/**
 * 061 · D2 — El riel de iconos del escritorio: la marca arriba, las mismas
 * entradas del menú (según rol y banderas) como botones redondos, y abajo la
 * campana, Ajustes y la cuenta. La activa va rellena con la tinta del tema.
 */
function Riel({
  branding,
  menu,find,
  pathname,
  unread,
  userName,
  userPhoto,
  role,
  settingsItem,
  apariencia,
  campana,
  version,
  versionTitulo,
  onSalir,
}: {
  branding: Branding;
  menu: ReturnType<typeof workspaceMenu>;
  find:()=>void;
  pathname: string;
  unread: number;
  userName: string;
  userPhoto?: string;
  role: string;
  settingsItem?: NavItem;
  apariencia: Apariencia;
  campana: (expanded: boolean) => React.ReactNode;
  version: React.ReactNode;
  versionTitulo: string;
  onSalir: () => void;
}) {
  const {userKey, focus, setFocus} = useContext(InboxWorkspace);
  const [reduced, setCompact] = useState(false);
  const compact = focus || reduced;
  const menuKey = "wp.menu.compact." + userKey;
  useEffect(() => {
    try { setCompact((localStorage.getItem(menuKey) ?? localStorage.getItem("wp.menu.compact")) === "1"); } catch {}
  }, [menuKey]);
  function toggleMenu() {
    if (focus) setFocus(false);
    setCompact(!compact);
    try { localStorage.setItem(menuKey, compact ? "0" : "1"); } catch {}
  }
  const boton = (item: NavItem) => {
    const active = isNavActive(pathname, item.href);
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-label={item.label}
        aria-description={item.badge && unread > 0 ? `${unread} ${unread === 1 ? "mensagem não lida" : "mensagens não lidas"}` : undefined}
        title={item.label}
        aria-current={active ? "page" : undefined}
        className={cn(
          "wp-nav-link", compact && "justify-center"
        )}
      >
        <item.icon className="size-[19px] shrink-0" strokeWidth={1.8} aria-hidden />
        {!compact && <span>{item.label}</span>}
        {item.badge && unread > 0 && (
          <span className="pointer-events-none absolute right-px -top-2 flex h-4 min-w-4 items-center justify-center whitespace-nowrap rounded-full bg-brand px-1 text-[10px] font-semibold leading-none tabular-nums text-brand-fg ring-2 ring-card">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </Link>
    );
  };

  return (
    <nav
      aria-label="Seções"
      className={cn("wp-nav hidden shrink-0 flex-col lg:flex",side.rail)}
      data-compact={compact}
    >
      <div className={cn("flex items-center gap-2 py-3", compact ? "flex-col" : "justify-between pl-2")}>
        <Link href="/meu-dia" aria-label={`${branding.name} · Meu dia`} title="Meu dia" className="flex min-w-0 items-center rounded-lg">
          {compact ? <BrandTile branding={branding} className="size-10" /> : <BrandLogo branding={branding} />}
        </Link>
        <button type="button" onClick={toggleMenu} aria-expanded={!compact}
          aria-label={compact ? "Expandir menu" : "Recolher menu"}
          className="grid size-8 shrink-0 place-items-center rounded-lg hover:bg-white/10">
          {compact ? <PanelLeftOpen size={18}/> : <PanelLeftClose size={18}/>}
        </button>
      </div>
      <FindButton open={find} compact={compact}/>
      <div className="wp-nav-scroll">
        {compact ? <>
          {menu.pinned.map(boton)}
          {menu.sections.map((section,i)=><div key={section.label+i}>
            {(section.separated||(i===0&&menu.pinned.length>0))&&<hr className="my-2 border-[var(--wp-side-line)]"/>}
            {section.items.map((item,index)=><div key={item.href}>{index>0&&section.dividers.includes(item.href)&&<hr className="my-2 border-[var(--wp-side-line)]"/>}{boton(item)}</div>)}
          </div>)}
        </> : <ModuleList menu={menu} render={boton} pathname={pathname} unread={unread}/>}
      </div>
      <footer className={cn("flex flex-col items-center pt-2", compact && "gap-2")}>
        {role==="owner" && <button type="button" className={cn("wp-nav-link", compact && "justify-center")}
          aria-label="Perguntar ao CRM" aria-keyshortcuts="Alt+I" title="Perguntar ao CRM (Alt+I)"
          onClick={()=>window.dispatchEvent(new Event("wp:intelligence"))}>
          <MessageCircleQuestion size={19} aria-hidden />{!compact&&<span>Perguntar ao CRM</span>}
        </button>}
        <button type="button" className={cn("wp-nav-link", compact && "justify-center")}
          aria-label="Central de ajuda" title="Central de ajuda"
          onClick={() => window.dispatchEvent(new Event("wp:help"))}>
          <CircleHelp size={19} strokeWidth={1.8} aria-hidden />
          {!compact && <span>Central de ajuda</span>}
        </button>
        {settingsItem && boton(settingsItem)}
        <div className={cn("wp-rail-account flex w-full flex-col items-center", compact && "gap-2")}>
        {compact ? (
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-white [&>button]:text-inherit">{campana(false)}</span>
        ) : campana(true)}
        <AccountMenu compact={compact} userName={userName} userPhoto={userPhoto} role={role}
          apariencia={apariencia} onSalir={onSalir}
          version={version} versionTitulo={versionTitulo} />
      </div>
      </footer>
    </nav>
  );
}

function AccountMenu({
  mobile = false, compact = false, userName, userPhoto, role, apariencia,
  onSalir, version, versionTitulo, onNavigate,
}: {
  mobile?: boolean;
  compact?: boolean;
  userName: string;
  userPhoto?: string;
  role: string;
  apariencia: Apariencia;
  onSalir: () => void;
  version: React.ReactNode;
  versionTitulo: string;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const [cuenta, setCuenta] = useState(false);
  const cuentaRef = useRef<HTMLDivElement>(null);
  const accountButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!cuenta) return;
    const fuera = (e: PointerEvent) => {
      if (!cuentaRef.current?.contains(e.target as Node)) setCuenta(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setCuenta(false);
        accountButton.current?.focus();
      }
    };
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", fuera);
      document.removeEventListener("keydown", escape);
    };
  }, [cuenta]);

  return (
    <div ref={cuentaRef} className={cn(mobile ? "min-w-0 flex-1" : "relative", !mobile && !compact && "mt-1 w-full border-t border-[var(--wp-side-line)] pt-2")}>
      <button
        type="button"
        ref={accountButton}
        onClick={() => setCuenta((v) => !v)}
        aria-label="Sua conta"
        aria-expanded={cuenta}
        aria-haspopup="dialog"
        title={userName}
        className={cn(
          "flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          side.account,
          mobile ? "w-full gap-2.5 rounded-xl p-2 text-left" :
          compact ? "rounded-full" : "w-full gap-2.5 rounded-xl bg-white/[.06] p-2 text-left hover:bg-white/10 aria-expanded:bg-white/10"
        )}
      >
        <span className={cn("relative grid shrink-0 place-items-center rounded-full text-[13px] font-bold",
          compact ? "size-11 bg-riel-activo text-riel-activo-texto" : "size-9 bg-emerald-100 text-emerald-950")}>
          {initials(userName)}<PhotoOverlay src={userPhoto} />
        </span>
        {!compact && <>
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 break-words text-[13px] font-semibold leading-4">{userName}</span>
            <small className="mt-0.5 block text-xs">{role === "owner" ? "Proprietário" : role === "admin" ? "Administrador" : "Equipe"}</small>
          </span>
          <ChevronRight size={15} className={cn("shrink-0", mobile ? (cuenta ? "rotate-90" : "-rotate-90") : "text-white/70")} aria-hidden />
        </>}
      </button>
      {cuenta && (
        <div
          role="dialog"
          aria-label="Sua conta"
          className={cn(
            "absolute z-50 overflow-y-auto overscroll-contain rounded-2xl border bg-[var(--bg-raised)] text-foreground shadow-pop",
            mobile ? "inset-x-0 bottom-full mb-2 max-h-[calc(100dvh-7rem)]" : "bottom-0 left-full ml-3 w-64 max-h-[calc(100dvh-2rem)]"
          )}
        >
          <div className="flex items-center gap-2.5 border-b bg-brand-tint p-3">
            <span className="relative grid size-9 shrink-0 place-items-center rounded-full border border-brand-soft bg-card text-xs font-bold text-brand-text" aria-hidden>
              {initials(userName)}<PhotoOverlay src={userPhoto} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{userName}</p>
              <p className="text-xs text-text-2">{role === "owner" ? "Proprietário" : "Equipe"}</p>
            </div>
          </div>
          <div className="p-2 [&>button]:w-full">
          <div className="flex items-center justify-between rounded-lg px-2.5 py-1.5 text-sm text-text-2">
            Tema
            <ThemeToggle initial={apariencia} />
          </div>
          <Link href="/perfil" className={navItemClass(pathname === "/perfil")} onClick={() => { setCuenta(false); onNavigate?.(); }}>
            <UserRound className="h-5 w-5" strokeWidth={1.8} /> Meu perfil
          </Link>
          <BotonActivarAvisos className={navItemClass(false)} />
          <BotonInstalar className={navItemClass(false)} />
          <button
            type="button"
            onClick={onSalir}
            className={cn(navItemClass(false), "w-full")}
          >
            <LogOut className="h-5 w-5 shrink-0 text-text-3" strokeWidth={1.8} aria-hidden />
            Sair
          </button>
          </div>
          <p className="border-t bg-subtle px-3 py-2 font-mono text-[10.5px] tracking-[0.06em] text-text-2" title={versionTitulo}>
            {version}
          </p>
        </div>
      )}
    </div>
  );
}
