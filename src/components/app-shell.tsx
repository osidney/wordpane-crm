"use client";

import type { CrmAccess } from "@/lib/auth/crm-access";

import { showBusinessHub } from "@/lib/business-access";
import { BusinessHubVisible } from "./ui/business-hub-link";
import { InboxWorkspace } from "./inbox/inbox-view";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { SnoozeProvider } from "@/components/ui/snoozes";
import { ActionReminders, RemindersProvider } from "@/components/pipeline/action-reminders";
import { Menu } from "lucide-react";
import type { Branding } from "@/lib/branding";
import type { Apariencia } from "@/lib/temas";
import type { ResolvedCommit } from "@/lib/version";
import type { VerticalId } from "@/lib/verticals";
import { EmailMarketingContext } from "@/components/email-marketing/module-context";
import { ProposalsModuleContext } from "@/components/proposals/module-context";
import { FollowupModuleContext } from "@/components/followup/workspace";
import { TasksModuleContext } from "@/components/tasks/module-context";
import { InstallInvite } from "@/components/pwa";
import { PwaUpdate } from "@/components/pwa-update";
import { AppNav } from "@/components/app-nav";
import { BrandLogo } from "@/components/brand-mark";
import { cn } from "@/lib/utils";
import { BandaSinConexion } from "@/components/banda-sin-conexion";
import { MessageCircleQuestion } from "lucide-react";
import { AtajosGlobales } from "@/components/atajos-globales";
import { AvisoEsperando, WaitingSlotContext } from "@/components/esperando/aviso-esperando";
import type { AvisoEsperandoDto } from "@/lib/esperando";

/**
 * Cascarón de la app en dos modos:
 *
 * - Escritorio (lg+): el panel lateral es una columna fija, como siempre.
 * - Móvil/tableta: el lateral sale de la izquierda como cajón sobre un velo,
 *   y arriba queda una barra azul marino con el hamburguesa y la marca. El
 *   cajón se cierra solo al navegar (el `pathname` cambia) y con Escape.
 *
 * La altura usa `100dvh` (no `100vh`) porque en el navegador móvil la barra de
 * direcciones se encoge al hacer scroll: con `vh` el compositor de la Bandeja
 * queda debajo del borde visible.
 */
export function AppShell({
  branding,
  userKey,
  userName,
  userPhoto,
  role,
  access,
  initialAlerts,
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
  aviso = null,
  esperando = null,
  children,
}: {
  branding: Branding;
  userKey: string;
  userName: string;
  userPhoto?: string;
  role: string;
  access?: CrmAccess;
  initialAlerts?: import("@/lib/settings-center").Preference|null;
  apariencia: Apariencia;
  /** Commit resuelto en el servidor, con su procedencia (ver `resolveCommit`). */
  commit?: ResolvedCommit;
  /** 015 — ¿esta instancia tiene agenda? Lo decide el servidor. */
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
  /**
   * Franja de aviso por encima de TODA la aplicación (#85).
   *
   * Va aquí y no dentro de una pantalla porque lo que anuncia no es de una
   * pantalla: es que el agente no puede contestar. Quien tiene ese problema
   * no está mirando Ajustes, está mirando su bandeja y preguntándose por qué
   * no responde nadie.
   */
  aviso?: React.ReactNode;
  /**
   * 077 — Quién mira y qué eligió ver de «Esperando» (cintillo, aviso,
   * sonido). Con null no se pinta ni el cintillo ni el aviso.
   */
  esperando?: ({ userId: string } & AvisoEsperandoDto) | null;
  children: React.ReactNode;
}) {
  const [shortcutSlot, setShortcutSlot] = useState<HTMLDivElement | null>(null);
  const [waitingSlot, setWaitingSlot] = useState<HTMLDivElement | null>(null);
  const [noticeStack, setNoticeStack] = useState<HTMLDivElement | null>(null);
  const pathname = usePathname();
  const esBandeja = pathname === "/inbox" || pathname.startsWith("/inbox/");
  const [focus, setFocus] = useState(false);
  const [navOpen, setNavOpen] = useState(false);

  // Navegar = cerrar el cajón. Sin esto, tocar "Pipeline" deja el velo encima
  // de la pantalla recién cargada.
  useEffect(() => {
    setNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!navOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) setNavOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navOpen]);

  return (
    // 061 · D1 — El marco: en escritorio la app son tarjetas separadas sobre
    // un fondo suave; en el teléfono la pantalla entera es la tarjeta.
    <EmailMarketingContext.Provider value={emailMarketing}><ProposalsModuleContext.Provider value={proposals}><TasksModuleContext.Provider value={tasks}><FollowupModuleContext.Provider value={followup}><SnoozeProvider key={userKey} userKey={userKey}><RemindersProvider>
    <InboxWorkspace.Provider value={{ userKey, focus: esBandeja && focus, setFocus }}>
    <div className="app-marco app-escala flex overflow-hidden lg:gap-[var(--hueco)] lg:p-[var(--hueco)]">
      {navOpen && (
        <button
          aria-label="Fechar menu"
          tabIndex={-1}
          onClick={() => setNavOpen(false)}
          className="fixed inset-0 z-40 bg-overlay lg:hidden"
        />
      )}

      <AppNav
        userKey={userKey}
        branding={branding}
        commit={commit}
        userName={userName} userPhoto={userPhoto}
        role={role}
        access={access}
        apariencia={apariencia}
        manualMenu={manualMenu}
        menuFavorites={menuFavorites}
        menuOrder={menuOrder}
        academy={academy} marketing={marketing} commerce={commerce} inter={inter} fiscal={fiscal} proposals={proposals}
        tasks={tasks}
        followup={followup}
        instagramAutomations={instagramAutomations}
        prospecting={prospecting}
        gym={gym}
        verticals={verticals}
        mailbox={mailbox}
        forms={forms} campaigns={campaigns} emailMarketing={emailMarketing}
        recurring={recurring}
        agenda={agenda}
        shortcutSlot={shortcutSlot}
        onOpen={() => setNavOpen(true)}
        open={navOpen}
        onClose={() => setNavOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col bg-background lg:bg-transparent">
        <header className="crm-mobile-bar relative isolate z-10 flex h-12 shrink-0 items-center gap-2 border-b bg-background px-2.5 text-foreground lg:hidden">
          <button
            onClick={() => setNavOpen(true)}
            aria-label="Abrir menu"
            aria-expanded={navOpen}
            className="grid size-9 place-items-center rounded-xl border bg-subtle text-text-2 hover:bg-accent hover:text-foreground"
          >
            <Menu className="h-5 w-5" strokeWidth={1.8} />
          </button>
          <Link href="/meu-dia" aria-label={`${branding.name} · Meu dia`} className="inline-flex min-w-0 rounded-md"><BrandLogo branding={branding} /></Link>
          <div id="crm-mobile-actions" className="ml-auto flex shrink-0 items-center gap-1 empty:hidden">
            {role==="owner"&&<button type="button" aria-label="Perguntar ao CRM" className="grid size-9 place-items-center rounded-xl text-brand-text" onClick={()=>window.dispatchEvent(new Event("wp:intelligence"))}><MessageCircleQuestion size={19}/></button>}
          </div>
        </header>

        {userKey && pathname === "/meu-dia" && <InstallInvite userKey={userKey} />}
        {aviso}
        <div className="pointer-events-none fixed bottom-4 has-[[data-left=true]]:left-4 has-[[data-left=true]]:right-auto right-4 z-50 grid grid-cols-1 max-h-[calc(100dvh-2rem)] w-[min(386px,calc(100vw-2rem))] gap-2 overflow-y-auto overscroll-contain rounded-2xl empty:hidden">
          <ActionReminders preferences={initialAlerts?.section==="alerts"?initialAlerts.value:undefined} />
          <div ref={setNoticeStack} className="contents empty:hidden" />
        </div>
        {/* 077 — Clientes que esperan a una persona, desde cualquier pantalla. */}
        {esperando && (
          <AvisoEsperando
            userId={esperando.userId}
            noticeStack={noticeStack}
            waitingSlot={esBandeja ? waitingSlot : null}
            inicial={{ modo: esperando.modo, sonido: esperando.sonido }}
          />
        )}
        {/* 056 — El tiempo real caído se ve desde cualquier pantalla. */}
        <BandaSinConexion />
        <PwaUpdate />
        {/* 055 — Ctrl+K y «?» desde cualquier pantalla. */}
        <AtajosGlobales access={access} role={role} modules={{ ...Object.fromEntries(verticals.map(id => [id, true])), agenda, forms, campaigns, gym, mailbox, proposals, prospecting, recurring, inter, tasks }} />

        {/* La Bandeja trae sus propias tarjetas (lista, hilo, panel); el resto
            de las pantallas vive en una sola. */}
        <main
          className={cn(
            "min-h-0 min-w-0 flex-1 overflow-hidden bg-background",
            esBandeja ? "lg:bg-transparent" : "lg:tarjeta crm-card"
          )}
        >
          <BusinessHubVisible.Provider value={showBusinessHub({role, access}, gym ? [...verticals, "gym"] : verticals)}>
            <WaitingSlotContext.Provider value={setWaitingSlot}>{children}</WaitingSlotContext.Provider>
          </BusinessHubVisible.Provider>
        </main>
        <div ref={setShortcutSlot} className="shrink-0 empty:hidden lg:hidden" />
      </div>
    </div>
    </InboxWorkspace.Provider>
    </RemindersProvider></SnoozeProvider></FollowupModuleContext.Provider></TasksModuleContext.Provider></ProposalsModuleContext.Provider></EmailMarketingContext.Provider>
  );
}
