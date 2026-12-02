export type InboxAccount = {
  accountId: string;
  name: string;
  platform: string;
};
export type ZernioThread = {
  id: string;
  proof: string;
  name: string;
  preview: string;
  picture?: string | null;
};
export type ZernioMessage = {
  id: string;
  text: string;
  outgoing: boolean;
  time: string;
};
export type InboxPage<T> = { items: T[]; next: string | null };

export const nativeZernioSettings: Record<string, string | undefined> = {
  instagram: "/settings/instagram",
  facebook: "/settings/messenger",
  messenger: "/settings/messenger",
  tiktok: "/settings/tiktok",
};
