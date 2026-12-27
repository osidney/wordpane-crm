export const WAME_CHANNELS = ["whatsapp", "instagram", "messenger", "telegram"] as const;
export type WameChannel = (typeof WAME_CHANNELS)[number];

export type WameSummary = {
  id: string;
  name: string;
  last4: string;
  connected: boolean;
  blocked: boolean;
  webhook: "enabled" | "disabled" | "unknown";
  enabledChannels: WameChannel[];
  lastInbound: Partial<Record<WameChannel, string>>;
  checkedAt: string;
};

export function wameIdentity(id: string, channel: WameChannel, peer: string) {
  return `wame:${id}:${channel}:${peer}`;
}

export function parseWameIdentity(value: string) {
  const match = /^wame:([\w-]+):(whatsapp|instagram|messenger|telegram):(.+)$/.exec(value);
  if (!match) return null;
  return { id: match[1]!, channel: match[2] as WameChannel, peer: match[3]! };
}

// No Telegram, o identificador de mensagem é local ao chat.
export function wameMessageId(id: string, channel: WameChannel, peer: string, externalId: string) {
  return wameIdentity(id, channel, channel === "telegram" ? `${peer}_${externalId}` : externalId);
}
