export type InboxAccount = {
  accountId: string;
  name: string;
  platform: string;
};
export type ZernioThread = {
  assigneeId?: string | null;
  archived?: boolean;
  receivedAt?: string;
  id: string;
  proof: string;
  name: string;
  preview: string;
  subject?: string;
  time?: string;
  unread?: boolean;
  /** O servidor de e-mail pode informar apenas o estado de leitura. */
  unreadCount?: number;
  picture?: string | null;
};
export type ZernioMessage = {
  id: string;
  text: string;
  outgoing: boolean;
  sender?: string;
  replyAddress?: string;
  canReply?: boolean;
  time: string;
};
export type InboxPage<T> = { items: T[]; next: string | null };

export const nativeZernioSettings: Record<string, string | undefined> = {
  instagram: "/settings/instagram",
  facebook: "/settings/messenger",
  messenger: "/settings/messenger",
  tiktok: "/settings/tiktok",
};

export function isEmailPlatform(platform: string) {
  return ["imap", "google", "microsoft", "gmail", "outlook"].includes(platform.toLowerCase());
}
export type InboxEmail = ZernioThread & { portal?:import("./portal-inbox").PortalRow; social?:import("./inbox-social").Social; account: InboxAccount; key: string };
