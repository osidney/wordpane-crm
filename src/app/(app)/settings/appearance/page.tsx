import Link from "next/link";
import { Bell, Image as ImageIcon, MonitorCog, Palette } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import styles from "@/components/settings/customization.module.css";
import { cookies } from "next/headers";
import { AparienciaClient } from "@/components/settings/apariencia-client";
import { InboxSoundsCard } from "@/components/settings/inbox-sounds-card";
import { EsperandoCard } from "@/components/settings/esperando-card";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { avisoEsperandoDeCookie, ESPERANDO_COOKIE } from "@/lib/esperando";
import { aparienciaActual } from "@/server/apariencia";

export const dynamic = "force-dynamic";

/**
 * 062 — Ajustes → Apariencia: la ve todo el equipo; el predeterminado, quien
 * configura. 077 — Debajo, lo que cada persona ve cuando un cliente espera.
 */
export default async function AparienciaPage({ searchParams }: {searchParams: Promise<{ guia?: string }>}) {
  const { guia } = await searchParams;
  const view = guia === "fundos" || guia === "sons" ? guia : "geral";
  const session = await getSessionOrNull();
  const { apariencia, propia, delNegocio } = await aparienciaActual(session?.organizationId);
  const esperando = avisoEsperandoDeCookie((await cookies()).get(ESPERANDO_COOKIE)?.value);
  return (
    <div className={styles.page}>
      <PageHeader variant="featured" icon={MonitorCog} title="Aparência"
        description="Ajuste o tema, as fontes, os avisos e o fundo das conversas." />
      <nav aria-label="Guias de Aparência" className={styles.tabs}>
        <Link href="/settings/appearance" aria-current={view === "geral" ? "page" : undefined}><Palette size={16} aria-hidden /> Tema e fontes</Link>
        <Link href="/settings/appearance?guia=fundos" aria-current={view === "fundos" ? "page" : undefined}><ImageIcon size={16} aria-hidden /> Fundo das conversas</Link>
        <Link href="/settings/appearance?guia=sons" aria-current={view === "sons" ? "page" : undefined}><Bell size={16} aria-hidden /> Sons e avisos</Link>
      </nav>
      {view !== "sons" && <AparienciaClient
        view={view}
        inicial={apariencia}
        propia={propia}
        delNegocio={delNegocio}
        puedeConfigurar={canConfigure(session?.role)}
      />}
      {view === "sons" && <InboxSoundsCard />}
      {view !== "fundos" && <EsperandoCard inicial={esperando} />}
    </div>
  );
}
