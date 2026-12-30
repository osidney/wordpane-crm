import { getSessionOrNull } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/crm-access";
import { TeamClient } from "@/components/settings/team-client";
import { connectionAccessSettings } from "@/server/channels/connection-access";
import styles from "@/components/settings/customization.module.css";

export const dynamic = "force-dynamic";

export default async function TeamSettingsPage() {
  const session = await getSessionOrNull();
  const manage = !!session && hasPermission(session, "managePermissions");
  const connections =
    session && manage && session.role !== "owner"
      ? await connectionAccessSettings(session.organizationId)
          .then(({ accounts }) =>
            accounts.map(({ name, channel, restricted, memberIds }) => ({
              name,
              channel,
              restricted,
              memberIds,
            })),
          )
          .catch(() => undefined)
      : undefined;
  return (
    <div className={styles.page}>
      <TeamClient manage={manage} connections={connections} />
    </div>
  );
}
