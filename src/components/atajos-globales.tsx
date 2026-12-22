"use client";

import { canUseModule, pageModule, type CrmAccess } from "@/lib/auth/crm-access";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Keyboard, MessageCircle, Search } from "lucide-react";
import { ATAJOS, esAyuda, esBarraDeComandos, esCampoDeTexto } from "@/lib/atajos";
import { urlDeConversacion } from "@/lib/avisos-sistema";
import { appNavGroups, SETTINGS_ITEM, type NavItem } from "@/lib/nav";
import { matchesQuery } from "@/lib/search";
import { listaVigente } from "@/lib/lista-compartida";
import { cn } from "@/lib/utils";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { abrirConversacionDeAviso } from "./avisos-de-mensajes";

/**
 * 055 — Los atajos de cualquier pantalla: Ctrl+K (⌘K) abre la barra de
 * comandos (D1) y «?» la ayuda de atajos (D2). Va en el AppShell.
 */

/** Algún diálogo o menú abierto: los atajos de una tecla no actúan (D4). */
export function hayDialogoAbierto(): boolean {
  return document.querySelector('dialog[open], [role="dialog"], [role="menu"]') !== null;
}

type NavigationModules = Omit<Parameters<typeof appNavGroups>[0], "role" | "delegated">;

type Conversacion = { id: string; contact: { name: string; phone: string | null } };
type Resultado =
  | { clase: "pantalla"; item: NavItem }
  | { clase: "conversacion"; conv: Conversacion };

const MAX_CONVERSACIONES = 8;

export function AtajosGlobales({ access, modules, role }: { access?: CrmAccess; modules: NavigationModules; role: string }) {
  const [abierto, setAbierto] = useState<"barra" | "ayuda" | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (esBarraDeComandos(e)) {
        e.preventDefault();
        setAbierto((v) => (v === "barra" ? null : "barra"));
        return;
      }
      if (esAyuda(e) && !esCampoDeTexto(e.target) && !hayDialogoAbierto()) {
        e.preventDefault();
        setAbierto("ayuda");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (abierto === "barra") {
    return <BarraDeComandos access={access} modules={modules} role={role} onClose={() => setAbierto(null)} />;
  }
  if (abierto === "ayuda") return <AyudaAtajos onClose={() => setAbierto(null)} />;
  return null;
}

function BarraDeComandos({
  access,
  modules,
  role,
  onClose,
}: {
  access?: CrmAccess;
  modules: NavigationModules;
  role: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [activo, setActivo] = useState(0);
  const [conversaciones, setConversaciones] = useState<Conversacion[]>([]);
  const listaRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (access?.policy && !canUseModule({ access, role }, "inbox")) return;
    // 064 — Con la Bandeja abierta, su lista ya está al día: no se pide otra.
    const vigente = listaVigente();
    if (vigente) {
      setConversaciones(vigente);
      return;
    }
    let vivo = true;
    void fetch("/api/conversations")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { conversations?: Conversacion[] } | null) => {
        if (vivo && d?.conversations) setConversaciones(d.conversations);
      })
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [access, role]);

  const resultados = useMemo<Resultado[]>(() => {
    const pantallas = [...appNavGroups({ ...modules, intelligence: role === "owner", role, delegated: !!access?.policy }).flatMap((g) => g.items), SETTINGS_ITEM]
      .filter(item => {
        const section = pageModule(item.href);
        return (!section || (!access?.policy && !access?.confidential && !access?.connectionLimited) || canUseModule({ access, role }, section)) &&
          matchesQuery(q, { text: [item.label] });
      })
      .map((item) => ({ clase: "pantalla" as const, item }));
    const convs = conversaciones
      .filter((c) => matchesQuery(q, { text: [c.contact.name], phone: c.contact.phone }))
      .slice(0, MAX_CONVERSACIONES)
      .map((conv) => ({ clase: "conversacion" as const, conv }));
    return [...pantallas, ...convs];
  }, [q, conversaciones, modules, role, access]);

  useEffect(() => setActivo(0), [q]);
  useEffect(() => {
    listaRef.current
      ?.querySelector<HTMLElement>(`[data-indice="${activo}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activo]);

  function ir(r: Resultado | undefined) {
    if (!r) return;
    onClose();
    if (r.clase === "pantalla") router.push(r.item.href);
    else abrirConversacionDeAviso(urlDeConversacion(r.conv.id), (u) => router.push(u));
  }

  const primeraConversacion = resultados.findIndex((r) => r.clase === "conversacion");

  return (
    <CrmDialog
      title="Barra de comandos"
      icon={Search}
      onClose={onClose}
      compact
      footer={
        <p className="w-full text-xs text-text-2">
          <kbd>↑</kbd> <kbd>↓</kbd> para navegar · <kbd>Enter</kbd> para abrir
        </p>
      }
    >
        <div className="mb-2 flex items-center gap-2 rounded-xl border bg-subtle px-3 focus-within:ring-2 focus-within:ring-ring">
          <Search className="h-4 w-4 shrink-0 text-text-3" strokeWidth={1.8} aria-hidden />
          <input
            data-dialog-autofocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            role="combobox"
            aria-expanded="true"
            aria-controls="barra-resultados"
            aria-activedescendant={resultados.length ? `barra-opcion-${activo}` : undefined}
            aria-label="Buscar página ou conversa"
            placeholder="Buscar página ou conversa…"
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActivo((i) => Math.min(i + 1, Math.max(resultados.length - 1, 0)));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActivo((i) => Math.max(i - 1, 0));
              } else if (e.key === "Enter") {
                e.preventDefault();
                ir(resultados[activo]);
              } else if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              }
            }}
            className="h-10 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-text-3"
          />
        </div>
        <ul id="barra-resultados" ref={listaRef} role="listbox" className="max-h-[46dvh] overflow-y-auto overscroll-contain rounded-xl border p-1.5">
          {resultados.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-text-3">Nenhum resultado para “{q}”.</li>
          )}
          {resultados.map((r, i) => (
            <li key={r.clase === "pantalla" ? r.item.href : r.conv.id} role="presentation">
              {(i === 0 || i === primeraConversacion) && (
                <span className="kicker block px-2.5 pb-1 pt-2 text-text-3" aria-hidden>
                  {r.clase === "pantalla" ? "Páginas" : "Conversas"}
                </span>
              )}
              <div
                id={`barra-opcion-${i}`}
                data-indice={i}
                role="option"
                aria-selected={i === activo}
                onMouseMove={() => setActivo(i)}
                onClick={() => ir(r)}
                className={cn(
                  "flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-sm",
                  i === activo ? "bg-brand-tint text-brand-text" : "text-foreground"
                )}
              >
                {r.clase === "pantalla" ? (
                  <r.item.icon className="h-4 w-4 shrink-0 text-text-3" strokeWidth={1.8} aria-hidden />
                ) : (
                  <MessageCircle className="h-4 w-4 shrink-0 text-text-3" strokeWidth={1.8} aria-hidden />
                )}
                <span className="min-w-0 flex-1 truncate">
                  {r.clase === "pantalla" ? r.item.label : r.conv.contact.name}
                </span>
                {r.clase === "conversacion" && r.conv.contact.phone && (
                  <span className="shrink-0 font-mono text-[11px] text-text-3">{r.conv.contact.phone}</span>
                )}
              </div>
            </li>
          ))}
        </ul>
    </CrmDialog>
  );
}

function AyudaAtajos({ onClose }: { onClose: () => void }) {
  const grupos = ["Qualquer página", "Caixa de entrada"] as const;
  return (
    <CrmDialog
      title="Atalhos de teclado"
      description="No Mac, use ⌘ no lugar de Ctrl e Option no lugar de Alt."
      icon={Keyboard}
      onClose={onClose}
      compact
    >
        {grupos.map((g) => (
          <section key={g} className="mb-3 overflow-hidden rounded-xl border last:mb-0">
            <h3 className="border-b bg-subtle px-3 py-2 text-sm font-semibold">{g}</h3>
            <dl className="divide-y">
              {ATAJOS.filter((a) => a.donde === g).map((a) => (
                <div key={a.que} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                  <dt>{a.que}</dt>
                  <dd className="flex shrink-0 gap-1">
                    {a.teclas.map((t) => (
                      <kbd
                        key={t}
                        className="min-w-[1.6rem] rounded-md border border-border-strong bg-subtle px-1.5 py-0.5 text-center font-mono text-[11.5px]"
                      >
                        {t}
                      </kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
    </CrmDialog>
  );
}
