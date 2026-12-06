import { extraInboxEnabled } from "@/server/zernio/inbox-extra";
import { uazEnabled } from "@/server/uazapi/settings";
import { Settings2 } from "lucide-react";
import styles from "@/components/settings/settings-shell.module.css";
import { SettingsNav } from "@/components/settings/settings-nav";
import { canConfigure } from "@/lib/auth/roles";
import { getSessionOrNull } from "@/lib/auth/session";
import { apiV1Enabled } from "@/server/api-v1/flag";
import { atribucionEnabled } from "@/server/attribution/flag";
import { isChannelEnabled } from "@/server/channels/enabled";

// La bandera se lee en cada petición: si esto se resolviera al construir, la
// imagen quedaría con la agenda apagada para siempre y encenderla en la
// plataforma no haría nada.
export const dynamic = "force-dynamic";

export default async function SettingsLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // 069 — Ajustes → API solo existe con la bandera y para quien configura.
  const session = await getSessionOrNull();
  const configurador = canConfigure(session?.role);
  const api = apiV1Enabled() && configurador;
  return (
    <div className={styles.shell}>
      <header className={`${styles.header} crm-panel-heading`}>
        <span className={styles.headingIcon}><Settings2 size={21} aria-hidden /></span>
        <h2>Configurações</h2>
      </header>
      <div className={styles.layout}>
        <SettingsNav
          atribucion={atribucionEnabled()}
          instagram={isChannelEnabled("instagram")}
          messenger={isChannelEnabled("messenger")}
          tiktok={isChannelEnabled("tiktok")}
          zernio={extraInboxEnabled() && configurador}
          uazapi={uazEnabled() && configurador}
          modules={configurador}
          api={api}
          smtp={session?.role === "owner"}
        />
        <div className={styles.content}>{children}</div>
      </div>
    </div>
  );
}
