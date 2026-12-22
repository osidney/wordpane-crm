"use client";

import { createContext, useEffect, useRef, useState } from "react";
import { useMobileLayout } from "@/components/ui/use-mobile-layout";
import { createPortal } from "react-dom";
import { floatingNoticeClass } from "@/components/floating-notice";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, BellOff, Clock, ChevronRight, Hourglass, Settings2, X } from "lucide-react";
import {
  claveDeEspera,
  ETIQUETA_MODO_ESPERANDO,
  guardarAvisadas,
  leerAvisadas,
  nivelDeEspera,
  nivelDoSla,
  nuevasParaAvisar,
  pedirVerEsperando,
  textoAviso,
  textoCintillo,
  textoMinutos,
  URL_AJUSTE_ESPERANDO,
  URL_ESPERANDO,
  type AvisoEsperandoDto,
  type Espera,
  type NivelEspera,
} from "@/lib/esperando";
import { urlDeConversacion } from "@/lib/avisos-sistema";
import { cn } from "@/lib/utils";
import {
  abrirConversacionDeAviso,
  mostrarAvisoSistema,
  permisoAvisos,
  reproducirAvisoEspera,
  sonidoActivado,
} from "@/components/avisos-de-mensajes";
import { guardarAvisoEsperando, useCambiosDeAjuste, useEsperas } from "./estado";

export const WaitingSlotContext = createContext<((element: HTMLDivElement | null) => void) | null>(null);

/** Los tres colores de la espera, con los tokens del tema (claro y oscuro). */
export const COLOR_NIVEL: Record<NivelEspera, string> = {
  neutro: "border-border-strong bg-subtle text-text-2",
  ambar: "border-warning-soft bg-warning-tint text-warning-text",
  rojo: "border-danger-soft bg-danger-tint text-danger-text",
};

/** «Atender»: con una sola, abre esa conversación; con varias, la pestaña. */
function urlParaAtender(esperas: readonly Espera[]): string {
  const una = esperas.length === 1 ? esperas[0] : null;
  return una ? `${urlDeConversacion(una.id)}&vista=esperando` : URL_ESPERANDO;
}

/**
 * 077 — El cintillo de arriba de toda la app y el aviso de los 15 minutos.
 *
 * - Cintillo: con al menos un cliente esperando, «N clientes esperan a una
 *   persona · el que más lleva: X min», del color del que más lleva, con
 *   enlace a la pestaña «Esperando». Sin ninguno no ocupa espacio.
 * - Aviso: cuando una espera pasa de 15 min, una vez por espera y por persona
 *   (en este navegador). Varias a la vez salen en UN aviso con un solo
 *   sonido. El sonido es de cada persona y se apaga desde aquí.
 * - Cada persona elige en Ajustes → Apariencia si ve los dos (lo de siempre),
 *   solo uno o nada; «Ocultar» en el cintillo lleva a ese ajuste.
 */
export function AvisoEsperando({
  userId,
  noticeStack,
  bellSlot,
  waitingSlot,
  inicial,
}: {
  userId: string;
  noticeStack: HTMLDivElement | null;
  bellSlot?: HTMLDivElement | null;
  waitingSlot?: HTMLDivElement | null;
  /** Qué eligió ver esta persona, resuelto en el servidor (sin parpadeo). */
  inicial: AvisoEsperandoDto;
}) {
  const router = useRouter();
  const panel = useRef<HTMLDivElement>(null);
  const mobile = useMobileLayout();
  const esperas = useEsperas();
  const [ajuste, setAjuste] = useState<AvisoEsperandoDto>(inicial);
  const sonidoRef = useRef(inicial.sonido);
  sonidoRef.current = ajuste.sonido;
  const { faixa, aviso: notificar } = ETIQUETA_MODO_ESPERANDO[ajuste.modo];
  const [aviso, setAviso] = useState<Espera[] | null>(null);
  useCambiosDeAjuste((a) => {
    setAjuste(a);
    if (!ETIQUETA_MODO_ESPERANDO[a.modo].aviso) setAviso(null);
  });
  const avisadas = useRef<Map<string, number> | null>(null);

  // Las esperas nuevas que cruzan los 15 min: se anotan ANTES de avisar, así
  // un refresco de la lista a mitad no repite el aviso.
  useEffect(() => {
    if (!esperas || !notificar) return;
    avisadas.current ??= leerAvisadas(userId);
    const nuevas = nuevasParaAvisar(esperas, avisadas.current);
    if (nuevas.length === 0) return;
    const ahora = Date.now();
    for (const e of nuevas) avisadas.current.set(claveDeEspera(e), ahora);
    guardarAvisadas(userId, avisadas.current);
    setAviso(nuevas);
    if (sonidoRef.current) reproducirAvisoEspera();
    // Con la pestaña de fondo y permiso dado, también un aviso del sistema.
    if (document.visibilityState !== "visible" && permisoAvisos() === "granted") {
      void mostrarAvisoSistema({
        titulo: "Aguardando uma pessoa",
        cuerpo: textoAviso(nuevas),
        tag: "esperando",
        silencioso: !sonidoRef.current || !sonidoActivado(),
        url: urlParaAtender(nuevas),
        alAbrir: (url) => abrirConversacionDeAviso(url, (u) => router.push(u)),
      });
    }
  }, [esperas, userId, router, notificar]);

  // Si ya nadie de los del aviso espera (alguien contestó), se va solo.
  const vigentes = aviso && esperas ? aviso.filter((p) => esperas.some((e) => e.id === p.id)) : null;
  useEffect(() => {
    if (aviso && vigentes && vigentes.length === 0) setAviso(null);
  }, [aviso, vigentes]);

  const sonido = ajuste.sonido;
  const botonSonido = (
    <button
      type="button"
      onClick={() => guardarAvisoEsperando({ ...ajuste, sonido: !sonido })}
      aria-pressed={sonido}
      aria-label={sonido ? "Som do aviso de espera ativado" : "Som do aviso de espera desativado"}
      title={sonido ? "Silenciar este aviso para mim" : "Ativar som deste aviso"}
      data-esperando-sonido
      className="inline-flex size-9 shrink-0 items-center justify-center rounded-md p-1 opacity-80 sm:size-6 hover:bg-black/5 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:bg-white/10"
    >
      {sonido ? <Bell className="h-4 w-4" strokeWidth={1.8} /> : <BellOff className="h-4 w-4" strokeWidth={1.8} />}
    </button>
  );

  if (!esperas?.length || (!faixa && !notificar)) return null;
  const masAntigua = esperas[0]!;
  const levels = esperas.map(e => e.sla ? nivelDoSla(e.sla, Date.now()) : nivelDeEspera(e.minutos));
  const nivel = levels.includes("rojo") ? "rojo" : levels.includes("ambar") ? "ambar" : "neutro";
  const mostrarAviso = notificar && vigentes?.length ? vigentes : null;

  // On small screens the same queue is already reachable in the strip.
  // Preserve the floating notice if the user explicitly disabled the strip.
  if (mobile && faixa && bellSlot) {
    const overdue = esperas.filter((item, i) => item.sla && levels[i] === "rojo").length;
    const label = overdue
      ? (overdue === 1 ? "1 conversa" : overdue + " conversas") + " com SLA vencido"
      : esperas.length === 1 ? "1 cliente aguardando" : esperas.length + " clientes aguardando";
    const strip = (
      <div data-esperando-cintillo data-total={esperas.length} role="status"
        className={cn("mx-3 my-1 flex min-h-10 shrink-0 items-center gap-2 rounded-lg border px-2 text-xs font-semibold", COLOR_NIVEL[nivel])}>
        <Clock className="size-4 shrink-0" aria-hidden />
        <span className="min-w-0 flex-1">{label}</span>
        <Link href={URL_ESPERANDO} data-esperando-ver onClick={() => { setAviso(null); pedirVerEsperando(); }}
          className="inline-flex min-h-10 shrink-0 items-center gap-1">
          Ver fila <ChevronRight aria-hidden className="size-4" />
        </Link>
      </div>
    );
    return <>
      {waitingSlot ? createPortal(strip, waitingSlot) : strip}
      {createPortal(<>
        <button type="button" popoverTarget="waiting-alerts" aria-label={`Avisos de espera · ${label}`}
          className="relative grid size-10 place-items-center rounded-xl text-text-2 hover:bg-subtle">
          <Bell className="size-5" aria-hidden />
          {mostrarAviso && <span className="absolute right-2 top-1.5 size-2 rounded-full bg-danger-text" />}
        </button>
        <div id="waiting-alerts" ref={panel} popover="auto"
          className="fixed bottom-auto left-auto right-3 top-[calc(4rem+env(safe-area-inset-top))] m-0 w-[min(21rem,calc(100vw-1.5rem))] rounded-xl border bg-background p-3 text-sm text-foreground shadow-lg">
          <div className="flex items-center justify-between">
            <strong>{esperas.length === 1 ? "1 cliente aguardando" : esperas.length + " clientes aguardando"}</strong>
            {notificar && botonSonido}
          </div>
          <p className="text-xs text-text-2">Maior espera · {textoMinutos(masAntigua.minutos)}</p>
          {mostrarAviso && <p className="mt-2 break-words text-xs">{mostrarAviso.slice(0, 3).map(e => e.nombre).join(", ")}{mostrarAviso.length > 3 && "…"}</p>}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t pt-2">
            <Link href={URL_AJUSTE_ESPERANDO} onClick={() => panel.current?.hidePopover()} className="inline-flex min-h-10 items-center gap-1">
              <Settings2 className="size-4" aria-hidden /> Preferências
            </Link>
            <Link href={mostrarAviso ? urlParaAtender(mostrarAviso) : URL_ESPERANDO}
              onClick={() => { panel.current?.hidePopover(); setAviso(null); pedirVerEsperando(); }}
              className="inline-flex min-h-10 items-center rounded-lg bg-brand px-3 font-semibold text-brand-fg">
              {mostrarAviso ? "Atender" : "Ver fila"}
            </Link>
          </div>
        </div>
      </>, bellSlot)}
    </>;
  }

  return (
    <>
      {faixa && (
        <div
          role="status"
          data-esperando-cintillo
          data-total={esperas.length}
          className={cn(
            "flex shrink-0 items-center gap-x-1 gap-y-1 border-b px-2 py-1.5 text-[13px] sm:flex-wrap sm:py-2 sm:gap-x-3 sm:px-4 lg:rounded-[var(--radio-tarjeta)] lg:border",
            COLOR_NIVEL[nivel]
          )}
        >
          <Hourglass className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden />
          <span className="hidden min-w-0 flex-1 font-medium sm:block sm:basis-72">{textoCintillo(esperas.length, masAntigua.minutos)}</span>
          <span className="flex min-w-0 flex-1 flex-col pl-1 text-xs leading-4 sm:hidden">
            <strong className="font-semibold">{esperas.length === 1 ? "1 cliente aguardando" : esperas.length + " clientes aguardando"}</strong>
            <span className="text-[11px] tabular-nums">Maior espera · {textoMinutos(masAntigua.minutos)}</span>
          </span>
          <Link
            href={URL_ESPERANDO}
            onClick={() => pedirVerEsperando()}
            data-esperando-ver
            className="inline-flex min-h-9 shrink-0 items-center rounded-lg border border-current px-2 py-0.5 max-sm:text-xs sm:border-0 font-semibold underline-offset-2 sm:mr-0 sm:min-h-0 sm:px-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="sm:hidden">Ver fila</span>
            <span className="hidden sm:inline">Ver quem está aguardando</span>
          </Link>
          {notificar && botonSonido}
          <button
            type="button"
            onClick={() => router.push(URL_AJUSTE_ESPERANDO)}
            title="Personalizar este aviso" aria-label="Ocultar ou personalizar este aviso"
            data-esperando-ocultar
            className="inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center rounded-md px-2 py-0.5 sm:min-h-0 text-[12.5px] font-semibold opacity-80 hover:bg-black/5 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:bg-white/10"
          >
            <Settings2 className="size-4 sm:hidden" aria-hidden />
            <span className="hidden sm:inline">Ocultar</span>
          </button>
        </div>
      )}

      {mostrarAviso && noticeStack && createPortal(
        <div
          role="alertdialog"
          aria-labelledby="esperando-aviso-titulo"
          data-esperando-aviso
          className={floatingNoticeClass}
        >
          <div className="flex items-start gap-3">
            <span
              className={cn(
                "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border",
                COLOR_NIVEL.rojo
              )}
            >
              <Hourglass className="h-4 w-4" strokeWidth={1.9} aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p id="esperando-aviso-titulo" className="text-[14px] font-semibold leading-snug">
                {textoAviso(mostrarAviso)}
              </p>
              {mostrarAviso.length > 1 && (
                <p className="mt-1 truncate text-[12.5px] text-text-3">
                  {mostrarAviso.map((e) => e.nombre).join(", ")}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setAviso(null)}
              aria-label="Fechar aviso"
              className="shrink-0 rounded-md p-1 text-text-3 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-4 w-4" strokeWidth={2} />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-esperando-atender
              onClick={() => {
                const url = urlParaAtender(mostrarAviso);
                setAviso(null);
                pedirVerEsperando();
                abrirConversacionDeAviso(url, (u) => router.push(u));
              }}
              className="rounded-md bg-brand px-3 py-1.5 text-[13px] font-semibold text-brand-fg hover:bg-brand-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Atender
            </button>
            <button
              type="button"
              onClick={() => setAviso(null)}
              className="rounded-md px-3 py-1.5 text-[13px] font-semibold text-text-2 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Fechar
            </button>
            <span className="ml-auto flex items-center gap-1 text-[12px] text-text-3">
              {sonido ? "Com som" : "Sem som"}
              {botonSonido}
            </span>
          </div>
        </div>, noticeStack
      )}
    </>
  );
}
