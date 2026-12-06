"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { RateDto } from "@/lib/analytics";

/**
 * 019 — Contenedor de cada bloque de Resultados. Cada sección carga por su
 * cuenta: una lenta no retrasa a las demás y una rota no deja la pantalla en
 * blanco.
 *
 * Al cambiar el rango, lo anterior se queda a la vista atenuado hasta que
 * llega lo nuevo: vaciar la sección en cada cambio la haría saltar y
 * parpadear justo mientras el dueño compara.
 */
export function Section({
  title,
  hint,
  loading,
  error,
  hasData,
  empty,
  emptyText,
  right,
  children,
  id,
}: {
  title: string;
  hint?: string;
  loading: boolean;
  error?: string | null;
  /** Hay datos que pintar (aunque estén recargándose). */
  hasData: boolean;
  empty?: boolean;
  emptyText?: string;
  right?: ReactNode;
  children: ReactNode;
  id?: string;
}) {
  return (
    <section
      id={id}
      aria-busy={loading}
      className="min-w-0 overflow-hidden rounded-2xl border bg-card"
    >
      <header className="flex flex-wrap items-start justify-between gap-2 border-b bg-background px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <h2 className="text-base font-semibold tracking-tight sm:text-lg">{title}</h2>
          {hint && <p className="mt-0.5 text-xs text-text-3">{hint}</p>}
        </div>
        {right}
      </header>
      <div
        className={cn(
          "p-3 transition-opacity sm:p-4",
          loading && hasData && "opacity-60"
        )}
      >
        {error ? (
          <p className="py-6 text-center text-sm text-danger-text">{error}</p>
        ) : !hasData ? (
          <p className="py-6 text-center text-sm text-text-3">Calculando…</p>
        ) : empty ? (
          <p className="py-6 text-center text-sm text-text-3">
            {emptyText ?? "Nenhum dado neste período."}
          </p>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

/**
 * Una tasa NUNCA se muestra sola: siempre con el número que la sostiene, y
 * marcada cuando la muestra es chica.
 */
export function Rate({
  rate,
  unit = "casos",
  className,
}: {
  rate: RateDto;
  unit?: string;
  className?: string;
}) {
  if (rate.value === null) {
    return <span className={cn("text-text-3", className)}>sem dados</span>;
  }
  return (
    <span className={cn("inline-flex flex-wrap items-baseline gap-x-1.5", className)}>
      <span className={cn("font-medium", !rate.reliable && "text-text-2")}>
        {rate.value}%
      </span>
      <span className="text-xs text-text-3">
        de {rate.sample} {unit}
        {!rate.reliable && " · amostra pequena"}
      </span>
    </span>
  );
}

/** Subtítulo de un bloque dentro de una sección. */
export function Subhead({ children }: { children: ReactNode }) {
  return <h4 className="mb-2 text-[13px] font-semibold text-text-2">{children}</h4>;
}


export function ReportPanel({title,icon:Icon,children}:{title:string;icon:import("lucide-react").LucideIcon;children:ReactNode}){
 return <section aria-label={title} className="min-w-0 overflow-hidden rounded-xl border bg-card"><h3 className="flex items-center gap-2 border-b px-3 py-2.5 text-sm font-semibold"><span className="grid size-7 shrink-0 place-items-center rounded-lg bg-brand-tint text-brand-text"><Icon size={15} aria-hidden /></span>{title}</h3><div className="p-3 sm:p-4">{children}</div></section>;
}
