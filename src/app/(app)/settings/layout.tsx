import { isBrandingManaged } from "@/server/branding";
import { hasPermission,canUseModule } from "@/lib/auth/crm-access";
import {agendaEnabled} from "@/server/agenda/flag";
import { extraInboxEnabled } from "@/server/zernio/inbox-extra";
import { uazEnabled } from "@/server/uazapi/settings";
import { wameSettingsAccess } from "./wame/access";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import Link from "next/link";
import { ListChecks, Settings2 } from "lucide-react";
import styles from "@/components/settings/settings-shell.module.css";
import { SettingsNav } from "@/components/settings/settings-nav";
import { canConfigure } from "@/lib/auth/roles";
import { getSessionOrNull } from "@/lib/auth/session";
import { atribucionEnabled } from "@/server/attribution/flag";
import { enabledChannelsForOrg } from "@/server/channels/enabled";

// La bandera se lee en cada petición: si esto se resolviera al construir, la
// imagen quedaría con la agenda apagada para siempre y encenderla en la
// plataforma no haría nada.
export const dynamic = "force-dynamic";

export default async function SettingsLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const session = await getSessionOrNull();
  const configurador = canConfigure(session?.role);
  const wame = wameSettingsAccess(session);
  const enabled = await enabledChannelsForOrg(session?.organizationId);
  const org = session?.organizationId;
  const central = Boolean(configurador && org && (await extraInboxEnabled(org)));
  // Only hide shortcuts when there is another entry point for connecting.
  const visible = async (channel: "instagram" | "messenger" | "tiktok") => {
    if (!enabled.has(channel)) return false;
    if (!central || !org) return true;
    const table =
      schema[
        (
          {
            instagram: "instagramCredentials",
            messenger: "messengerCredentials",
            tiktok: "tiktokCredentials",
          } as const
        )[channel]
      ];
    const rows = await getDb()
      .select({ id: table.id })
      .from(table)
      .where(scoped(table.organizationId, org))
      .limit(1);
    return rows.length > 0;
  };
  const [instagram, messenger, tiktok] = await Promise.all([
    visible("instagram"),
    visible("messenger"),
    visible("tiktok"),
  ]);
  return (
    <div className={styles.shell}>
      <header className={`${styles.header} crm-panel-heading`}>
        <span className={styles.headingIcon}>
          <Settings2 size={19} aria-hidden />
        </span>
        <h2>Configurações</h2>
        {configurador && <Link className={styles.guideLink} href="/onboarding"><ListChecks size={16} aria-hidden />Guia de início</Link>}
      </header>
      <div className={styles.layout}>
        <SettingsNav
          managedBrand={await isBrandingManaged()}
          profiles={session?.role==="owner"}
          permissions={!!session&&hasPermission(session,"managePermissions")}
          dataTools={!!session&&canUseModule(session,"contacts")}
          calendar={agendaEnabled()}
          followups={!!session&&canUseModule(session,"inbox")}
          atribucion={atribucionEnabled()}
          instagram={instagram}
          messenger={messenger}
          tiktok={tiktok}
          zernio={central}
          socialStatus={!!wame || enabled.has("instagram") || enabled.has("messenger") || enabled.has("tiktok")}
          uazapi={uazEnabled() && configurador}
          wame={wame === "manage"}
          modules={configurador}
          api={configurador}
          birthdays={configurador}
          smtp={session?.role === "owner"}
        />
        <div className={styles.content}>{children}</div>
      </div>
    </div>
  );
}
