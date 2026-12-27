"use client";

import { createContext, useContext } from "react";
import Link from "next/link";
import { ChevronRight, PanelsTopLeft } from "lucide-react";

export const BusinessHubVisible = createContext(false);

export function BusinessHubLink() {
  const visible = useContext(BusinessHubVisible);
  if (!visible) return null;
  return (
    <Link href="/negocios" prefetch={false} data-business-home
      className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border bg-card px-2.5 text-xs font-semibold text-text-2 hover:border-brand-soft hover:text-brand-text"
      title="Consultar a programação e os registros de outros módulos">
      <PanelsTopLeft size={14} aria-hidden />Painel de negócios<ChevronRight size={13} aria-hidden />
    </Link>
  );
}
