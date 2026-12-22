import { CHANNEL_LABEL } from "./channels";
export const channelNames: Record<string, string> = {
  ...CHANNEL_LABEL, portal:"Portal do cliente",
  googlebusiness: "Google",
  facebook: "Facebook",
  linkedin: "LinkedIn",
  youtube: "YouTube",
  threads: "Threads",
  twitter: "X",
  x: "X",
  email: "E-mails",
  bluesky: "Bluesky",
  reddit: "Reddit",
  slack: "Slack",
  telegram: "Telegram",
};
import type { Area, Entry } from "./marketing-community";
import { isEmailPlatform, type InboxEmail } from "./zernio-inbox";
export type Mode = "public" | "private" | "note";
export type Reply = {
  origin?: "network" | "instagram" | "automation";
  id: string;
  mode: Mode;
  body: string;
  at: string;
  state: "pending" | "accepted" | "unknown";
};
export type Social = {
  section: Area;
  source: string;
  post?: string;
  caption?: string;
  item: Entry;
  history: Reply[];
  demo: boolean;
  writable: boolean;
};
export const labels = {
  comments: "Comentário",
  mentions: "Menção",
  reviews: "Avaliação",
};
export const interaction = (r: InboxEmail) =>
  r.portal?"portal":r.social?.section ??
  (isEmailPlatform(r.account.platform) ? "email" : "direct");
export const waiting = (r: InboxEmail) =>
  r.portal ? (!r.archived && ["open","progress"].includes(r.portal.status) && r.portal.author==="customer") : !!r.social &&
  !r.archived &&
  !r.social.item.reply &&
  !r.social.history.some((h) => h.mode !== "note" && h.state === "accepted");
export function socialMode(s: Social, platform: string, m: Mode) {
  if (m === "note") return true;
  if (
    !s.writable ||
    s.item.blocked ||
    s.item.reply ||
    s.history.some((h) => h.mode === m)
  )
    return false;
  return (
    m === "public" ||
    (s.section === "comments" && ["facebook", "instagram"].includes(platform))
  );
}
