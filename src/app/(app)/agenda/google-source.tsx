import { ChannelBadge } from "@/components/channel-badge";
import styles from "./agenda.module.css";

export function GoogleAgendaIcon({ size = 16 }: { size?: number }) {
  return (
    <i aria-hidden className={styles.googleIcon} style={{ width: size, height: size }}>
      <ChannelBadge channel="google" />
    </i>
  );
}

export const googleSource = { label: "Google Agenda", icon: GoogleAgendaIcon };
